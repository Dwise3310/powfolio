"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Factor = {
  id: string;
  status?: string;
  friendly_name?: string;
  factor_type?: string;
};

const APPS = [
  { id: "google", name: "Google Authenticator", hint: "Free on iOS and Android" },
  { id: "authy", name: "Authy", hint: "Backs up across devices" },
  { id: "1password", name: "1Password", hint: "If you already store logins there" },
  { id: "microsoft", name: "Microsoft Authenticator", hint: "Work and personal accounts" },
];

function collectFactors(data: { all?: Factor[]; totp?: Factor[] } | null): Factor[] {
  const all = data?.all || [];
  const totp = data?.totp || [];
  const byId = new Map<string, Factor>();
  for (const f of [...all, ...totp]) {
    if (f?.id) byId.set(f.id, f);
  }
  return [...byId.values()].filter((f) => (f.factor_type || "totp") === "totp");
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export default function MfaSetup({ enrolled }: { enrolled: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"loading" | "enroll" | "verify">(enrolled ? "verify" : "loading");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [app, setApp] = useState("google");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [existingName, setExistingName] = useState("Powfolio ops");
  const [locked, setLocked] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState(3);
  const bootstrapped = useRef(false);

  const groupedSecret = useMemo(() => {
    if (!secret) return "";
    return secret.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
  }, [secret]);

  const selectedApp = APPS.find((a) => a.id === app) || APPS[0];

  const applyLockPayload = useCallback((json: {
    locked?: boolean;
    remainingMs?: number;
    remainingAttempts?: number;
    message?: string | null;
    error?: string;
  }) => {
    if (typeof json.remainingAttempts === "number") setRemainingAttempts(json.remainingAttempts);
    if (json.locked) {
      setLocked(true);
      setRemainingMs(Number(json.remainingMs) || 0);
      setError(json.error || json.message || `Too many wrong codes. Locked for ${formatRemaining(Number(json.remainingMs) || 0)}.`);
    } else if (json.locked === false) {
      setLocked(false);
      setRemainingMs(0);
    }
  }, []);

  const refreshLockStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/mfa/verify");
      const json = (await res.json()) as {
        locked?: boolean;
        remainingMs?: number;
        remainingAttempts?: number;
        message?: string | null;
      };
      applyLockPayload(json);
      if (json.locked && json.message) setError(json.message);
    } catch {
      /* ignore status probe failures */
    }
  }, [applyLockPayload]);

  useEffect(() => {
    if (!locked || remainingMs <= 0) return;
    const tick = window.setInterval(() => {
      setRemainingMs((ms) => {
        const next = Math.max(0, ms - 1000);
        if (next <= 0) {
          setLocked(false);
          setRemainingAttempts(3);
          setError(null);
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [locked, remainingMs > 0]);

  const clearStuck = useCallback(async (action: "clear_unverified" | "reset_all") => {
    await fetch("/api/admin/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
  }, []);

  const startEnroll = useCallback(async () => {
    const supabase = createClient();
    const friendlyName = "Powfolio ops";
    const first = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName });
    if (!first.error && first.data) return first.data;

    const retryName = `Powfolio ops ${Date.now().toString().slice(-6)}`;
    const second = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: retryName });
    if (second.error) throw new Error(second.error.message);
    return second.data;
  }, []);

  const bootstrap = useCallback(
    async (forceNew: boolean) => {
      setBusy(true);
      setError(null);
      const supabase = createClient();
      try {
        await refreshLockStatus();
        const listed = await supabase.auth.mfa.listFactors();
        if (listed.error) throw new Error(listed.error.message);
        const factors = collectFactors(listed.data);
        const verified = factors.filter((f) => f.status === "verified");
        const unverified = factors.filter((f) => f.status !== "verified");

        if (verified[0]?.friendly_name) setExistingName(verified[0].friendly_name);

        if (verified.length && !forceNew) {
          setFactorId(verified[0].id);
          setQr(null);
          setSecret(null);
          setMode("verify");
          setBusy(false);
          return;
        }

        await clearStuck(forceNew ? "reset_all" : "clear_unverified");
        for (const factor of forceNew ? [...verified, ...unverified] : unverified) {
          await supabase.auth.mfa.unenroll({ factorId: factor.id }).catch(() => undefined);
        }

        const enrolledFactor = await startEnroll();
        setFactorId(enrolledFactor.id);
        setQr(enrolledFactor.totp.qr_code);
        setSecret(enrolledFactor.totp.secret);
        setCode("");
        setShowSecret(false);
        setMode("enroll");
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not start authenticator setup";
        if (message.toLowerCase().includes("already exists")) {
          setError(
            "An authenticator named \u201cPowfolio ops\u201d is already on this account. Enter the current 6-digit code from that app."
          );
          setMode("verify");
        } else {
          setError(message);
          setMode(enrolled ? "verify" : "enroll");
        }
      }
      setBusy(false);
    },
    [clearStuck, enrolled, startEnroll, refreshLockStatus]
  );

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    void bootstrap(false);
  }, [bootstrap]);

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.replace(/\s+/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setShowSecret(true);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (locked) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim(), factorId }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        locked?: boolean;
        remainingMs?: number;
        remainingAttempts?: number;
      };

      if (!res.ok || !json.ok) {
        applyLockPayload(json);
        setError(json.error || "Verification failed");
        setBusy(false);
        return;
      }

      setLocked(false);
      setRemainingMs(0);
      setRemainingAttempts(3);
      router.replace("/ops");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-xl animate-fade-in">
      <div className="mb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-primary">Ops security</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Connect an authenticator</h1>
        <p className="mt-2 text-sm leading-6 text-foreground-muted">
          Super Admin needs a time-based code from an app on your phone. Regular builder accounts are not asked for this.
        </p>
      </div>

      {mode === "loading" && (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-foreground-muted">
          Checking authenticator status\u2026
        </div>
      )}

      {mode === "enroll" && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-foreground-subtle">Step 1</p>
                <h2 className="mt-1 text-base font-semibold">Choose an authenticator app</h2>
              </div>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">Required once</span>
            </div>
            <p className="mt-1 text-xs text-foreground-subtle">Install one if you do not already have it, then come back here.</p>
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {APPS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setApp(item.id)}
                  className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                    app === item.id
                      ? "border-primary bg-primary/10 shadow-[0_0_0_1px_rgba(16,185,129,0.35)]"
                      : "border-border bg-surface-elevated hover:border-border-strong"
                  }`}
                >
                  <div className="text-sm font-medium">{item.name}</div>
                  <div className="mt-0.5 text-[11px] text-foreground-subtle">{item.hint}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-foreground-subtle">Step 2</p>
            <h2 className="mt-1 text-base font-semibold">Scan the QR or type the setup key</h2>
            <p className="mt-1 text-xs text-foreground-subtle">
              In {selectedApp.name}: Add account \u2192 Scan QR code. If the camera cannot scan, use the setup key instead.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
              <div className="mx-auto w-fit rounded-2xl bg-white p-3 shadow-sm">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="Powfolio ops authenticator QR code" className="h-44 w-44" />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center text-xs text-zinc-500">Preparing QR\u2026</div>
                )}
              </div>

              <div className="rounded-xl border border-border bg-surface-elevated p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium">Setup key</h3>
                  <button type="button" className="btn-ghost px-2 py-1 text-[11px]" onClick={() => setShowSecret((v) => !v)}>
                    {showSecret ? "Hide key" : "Show key"}
                  </button>
                </div>
                <p className="mt-1 text-[11px] leading-5 text-foreground-subtle">
                  Add account \u2192 Enter a setup key \u2192 account name <span className="text-foreground">Powfolio ops</span> \u2192 type Time-based.
                </p>
                <code className="mt-3 block break-all rounded-lg border border-border bg-background px-3 py-2.5 font-mono text-xs tracking-wide">
                  {secret ? (showSecret ? groupedSecret : "\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022") : "Generating key\u2026"}
                </code>
                <button type="button" className="btn-secondary mt-3 w-full text-xs" onClick={copySecret} disabled={!secret}>
                  {copied ? "Setup key copied" : "Copy setup key"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {mode === "verify" && !qr && (
        <section className="mb-4 rounded-2xl border border-border bg-surface p-5">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-foreground-subtle">Already connected</p>
          <h2 className="mt-1 text-base font-semibold">Open the app that already has this account</h2>
          <p className="mt-2 text-sm leading-6 text-foreground-muted">
            Look for <span className="font-medium text-foreground">{existingName}</span> in your authenticator and type the current 6-digit code below.
          </p>
        </section>
      )}

      {locked && (
        <div className="mb-4 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger">
          <p className="font-semibold">MFA locked</p>
          <p className="mt-1">
            3 wrong codes triggered a 3-hour lockdown. Try again in{" "}
            <span className="font-mono font-semibold">{formatRemaining(remainingMs)}</span>.
          </p>
        </div>
      )}

      {mode !== "loading" && (
        <form onSubmit={verify} className="mt-4 rounded-2xl border border-border bg-surface p-5">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-foreground-subtle">
            {mode === "enroll" ? "Step 3" : "Confirm"}
          </p>
          <label htmlFor="ops-otp" className="mt-1 block text-base font-semibold">
            Enter the 6-digit code
          </label>
          <input
            id="ops-otp"
            className="input mt-3 text-center text-2xl tracking-[0.55em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={8}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
            disabled={locked}
            required
          />
          {!locked && remainingAttempts < 3 && remainingAttempts > 0 && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              {remainingAttempts} attempt{remainingAttempts === 1 ? "" : "s"} left before a 3-hour lock.
            </p>
          )}
          {error && (
            <div className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>
          )}
          <button className="btn-primary mt-4 w-full" disabled={busy || locked || code.trim().length < 6}>
            {busy ? "Checking\u2026" : locked ? `Locked · ${formatRemaining(remainingMs)}` : "Verify and enter Ops"}
          </button>
        </form>
      )}
    </div>
  );
}
