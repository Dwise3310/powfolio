import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin/auth";
import {
  clearMfaLock,
  formatLockRemaining,
  getMfaLockStatus,
  MFA_MAX_FAILS,
  recordMfaFailure,
} from "@/lib/admin/mfa-lockout";

export const runtime = "nodejs";

type FactorRow = {
  id: string;
  status?: string;
  factor_type?: string;
};

function collectFactors(data: { all?: FactorRow[]; totp?: FactorRow[] } | null): FactorRow[] {
  const all = data?.all || [];
  const totp = data?.totp || [];
  const byId = new Map<string, FactorRow>();
  for (const f of [...all, ...totp]) {
    if (f?.id) byId.set(f.id, f);
  }
  return [...byId.values()].filter((f) => (f.factor_type || "totp") === "totp");
}

/** GET — lockout status for the ops MFA form. */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.session) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  const status = await getMfaLockStatus(gate.session.user.id);
  return NextResponse.json({
    locked: status.locked,
    fails: status.fails,
    remainingAttempts: status.remainingAttempts,
    remainingMs: status.remainingMs,
    maxFails: MFA_MAX_FAILS,
    message: status.locked
      ? `Too many wrong codes. Try again in ${formatLockRemaining(status.remainingMs)}.`
      : null,
  });
}

/** POST — verify TOTP with 3-strike / 3-hour lockout. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.session) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const userId = gate.session.user.id;
  const lock = await getMfaLockStatus(userId);
  if (lock.locked) {
    const retryAfter = Math.max(1, Math.ceil(lock.remainingMs / 1000));
    return NextResponse.json(
      {
        error: `Too many wrong codes. Locked for ${formatLockRemaining(lock.remainingMs)}.`,
        locked: true,
        remainingMs: lock.remainingMs,
        remainingAttempts: 0,
        retryAfterSeconds: retryAfter,
      },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { code?: string; factorId?: string };
  const code = String(body.code || "").replace(/\D/g, "").slice(0, 8);
  if (code.length < 6) {
    return NextResponse.json({ error: "Enter the 6-digit authenticator code." }, { status: 400 });
  }

  const supabase = await createClient();

  let factorId = typeof body.factorId === "string" ? body.factorId : null;
  if (!factorId) {
    const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
    if (listErr) {
      return NextResponse.json({ error: listErr.message }, { status: 400 });
    }
    factorId =
      collectFactors(factors).find((f) => f.status === "verified" || f.status === "unverified")?.id || null;
  }
  if (!factorId) {
    return NextResponse.json(
      { error: "No authenticator is attached yet. Start setup again so a QR code and key appear." },
      { status: 400 }
    );
  }

  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error) {
    return NextResponse.json({ error: challenge.error.message }, { status: 400 });
  }

  const result = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code,
  });

  if (result.error) {
    const after = await recordMfaFailure(userId);
    if (after.locked) {
      const retryAfter = Math.max(1, Math.ceil(after.remainingMs / 1000));
      return NextResponse.json(
        {
          error: `Wrong code. Locked for ${formatLockRemaining(after.remainingMs)} after ${MFA_MAX_FAILS} failed attempts.`,
          locked: true,
          remainingMs: after.remainingMs,
          remainingAttempts: 0,
          retryAfterSeconds: retryAfter,
        },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }
    return NextResponse.json(
      {
        error: `Wrong code. ${after.remainingAttempts} attempt${after.remainingAttempts === 1 ? "" : "s"} left before a 3-hour lock.`,
        locked: false,
        remainingAttempts: after.remainingAttempts,
        fails: after.fails,
      },
      { status: 401 }
    );
  }

  await clearMfaLock(userId);
  return NextResponse.json({ ok: true });
}
