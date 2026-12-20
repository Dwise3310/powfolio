"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  connectEthereumWallet,
  connectSolanaWallet,
  isEvmAddress,
  isSolanaAddress,
} from "@/lib/wallet";
import { checkWalletAvailable } from "@/lib/wallets/client-check";
import type { ExtraWallet } from "@/types/database";

type Mode = "pick" | "evm" | "solana" | "paste";

export default function ExtraWallets({
  profileId,
  initial,
}: {
  profileId: string;
  initial: ExtraWallet[];
}) {
  const router = useRouter();
  const [wallets, setWallets] = useState(initial);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("pick");
  const [paste, setPaste] = useState("");

  async function persist(next: ExtraWallet[]) {
    const supabase = createClient();
    const { error: err } = await supabase.from("profiles").update({ extra_wallets: next }).eq("id", profileId);
    if (err) {
      const taken = err.code === "23505" || (err.message || "").toLowerCase().includes("wallet");
      setError(
        taken
          ? "This wallet is already linked to another Powfolio account."
          : err.message.includes("column") || err.code === "42703"
            ? "Run supabase/extra_wallets.sql in Supabase first."
            : err.message
      );
      return false;
    }
    setWallets(next);
    router.refresh();
    return true;
  }

  async function addAddress(address: string, kind: "evm" | "solana") {
    const normalized = kind === "evm" ? address.toLowerCase() : address;
    if (wallets.some((w) => w.address.toLowerCase() === normalized.toLowerCase())) {
      setError("That wallet is already added.");
      return;
    }
    if (kind === "evm") {
      const check = await checkWalletAvailable(normalized);
      if (!check.ok) {
        setError(check.error);
        return;
      }
    }
    const ok = await persist([
      ...wallets,
      {
        address: normalized,
        label: label.trim() || (kind === "solana" ? `Solana ${wallets.length + 1}` : `Wallet ${wallets.length + 2}`),
      },
    ]);
    if (ok) {
      setLabel("");
      setPaste("");
      setMode("pick");
    }
  }

  async function addEvm() {
    setBusy(true);
    setError(null);
    try {
      const address = await connectEthereumWallet();
      await addAddress(address, "evm");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect EVM wallet");
    }
    setBusy(false);
  }

  async function addSolana() {
    setBusy(true);
    setError(null);
    try {
      const address = await connectSolanaWallet();
      await addAddress(address, "solana");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect Solana wallet");
      setMode("paste");
    }
    setBusy(false);
  }

  async function addPasted() {
    setBusy(true);
    setError(null);
    const raw = paste.trim();
    try {
      if (isEvmAddress(raw)) await addAddress(raw, "evm");
      else if (isSolanaAddress(raw)) await addAddress(raw, "solana");
      else setError("Paste a valid EVM (0x…) or Solana address.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add wallet");
    }
    setBusy(false);
  }

  async function removeWallet(address: string) {
    await persist(wallets.filter((w) => w.address !== address));
  }

  return (
    <div className="card space-y-2 p-3 mb-6">
      <h3 className="section-heading">More wallets</h3>
      <p className="text-[11px] text-foreground-subtle">
        Add an EVM wallet (MetaMask / WalletConnect) or a Solana wallet (Phantom). Solana stats only work with a Solana address.
      </p>
      {wallets.map((w) => (
        <div key={w.address} className="flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate">
            <span className="font-medium">{w.label}</span>{" "}
            <span className="font-mono text-foreground-subtle">
              {w.address.length > 12 ? `${w.address.slice(0, 6)}…${w.address.slice(-4)}` : w.address}
            </span>
            {isSolanaAddress(w.address) && (
              <span className="ml-1 rounded-full border border-border px-1.5 text-[10px] text-foreground-subtle">SOL</span>
            )}
          </span>
          <button type="button" className="btn-ghost text-danger text-[11px]" onClick={() => removeWallet(w.address)}>
            Remove
          </button>
        </div>
      ))}
      <input
        className="input text-sm"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Name this wallet (optional)"
      />
      {mode === "pick" && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={addEvm}>
            {busy ? "Connecting…" : "Connect EVM wallet"}
          </button>
          <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={addSolana}>
            {busy ? "Connecting…" : "Connect Solana wallet"}
          </button>
          <button type="button" className="btn-ghost text-xs" disabled={busy} onClick={() => setMode("paste")}>
            Paste address
          </button>
        </div>
      )}
      {mode === "paste" && (
        <div className="space-y-2">
          <input
            className="input text-sm font-mono"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder="0x… or Solana base58 address"
          />
          <div className="flex gap-2">
            <button type="button" className="btn-secondary text-xs" disabled={busy || !paste.trim()} onClick={addPasted}>
              {busy ? "Saving…" : "Add address"}
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={() => { setMode("pick"); setPaste(""); }}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
