"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CustomChainInput, ImportedTokenRef, OnchainChain, OnchainFootprint as Footprint, OnchainToken } from "@/lib/onchain";
import ActivityHeatmap from "@/components/profile/ActivityHeatmap";
import LatticeLoader from "@/components/ui/LatticeLoader";

export type NamedWallet = {
  address: string;
  label: string;
};

type Props = {
  address: string | null;
  ensName: string | null;
  arkhamUrl: string | null;
  owner?: boolean;
  profileId?: string | null;
  showDustTokens?: boolean;
  wallets?: NamedWallet[];
  customChains?: CustomChainInput[];
  publicChainIds?: string[] | null;
  importedTokens?: ImportedTokenRef[];
};

const HEADING = "section-heading";

const KII_PRESET: CustomChainInput = {
  id: "kiichain",
  name: "KiiChain",
  chainId: 1783,
  rpc: "https://json-rpc.kiivalidator.com",
  host: "https://blockscout.kiichain.io",
  explorer: "https://blockscout.kiichain.io/address/",
  native: "KII",
};

function usd(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value) || value <= 0) return "—";
  if (value < 0.01) return "<$0.01";
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "—";
  const delta = Date.now() - then;
  const mins = Math.floor(delta / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 45) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-1">
      <p className="text-[10px] uppercase tracking-wide text-foreground-subtle">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums leading-none">{value}</p>
    </div>
  );
}

export default function OnchainFootprint({
  address,
  ensName,
  arkhamUrl,
  owner = false,
  profileId = null,
  showDustTokens = false,
  wallets = [],
  customChains = [],
  publicChainIds = null,
  importedTokens = [],
}: Props) {
  const [activeWallet, setActiveWallet] = useState(address || "");
  const [data, setData] = useState<Footprint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDust, setShowDust] = useState(showDustTokens);
  const [chainId, setChainId] = useState<string>("");
  const [visibleIds, setVisibleIds] = useState<string[] | null>(publicChainIds);
  const [savedTokens, setSavedTokens] = useState<ImportedTokenRef[]>(importedTokens);
  const [tokenCa, setTokenCa] = useState("");
  const [tokenMsg, setTokenMsg] = useState<string | null>(null);
  const [importingToken, setImportingToken] = useState(false);
  const [chainForm, setChainForm] = useState({ name: "", chainId: "", rpc: "", explorer: "", native: "" });
  const [savingChain, setSavingChain] = useState(false);
  const [chainMsg, setChainMsg] = useState<string | null>(null);
  const [chainOpen, setChainOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loadStage, setLoadStage] = useState(0);
  const [reloadTick, setReloadTick] = useState(0);
  const [deepLoading, setDeepLoading] = useState(false);
  const knownChains = [
    { id: "ethereum", name: "Ethereum", chainId: "1", rpc: "https://ethereum.publicnode.com", host: "https://eth.blockscout.com", explorer: "https://etherscan.io", native: "ETH" },
    { id: "bitcoin", name: "Bitcoin", chainId: "0", rpc: "", explorer: "https://mempool.space", native: "BTC" },
    { id: "solana", name: "Solana", chainId: "0", rpc: "https://api.mainnet-beta.solana.com", explorer: "https://solscan.io", native: "SOL" },
    { id: "arbitrum", name: "Arbitrum", chainId: "42161", rpc: "https://arbitrum-one.publicnode.com", host: "https://arbitrum.blockscout.com", explorer: "https://arbiscan.io", native: "ETH" },
    { id: "robinhood", name: "Robinhood Chain", chainId: "4663", rpc: "https://rpc.mainnet.chain.robinhood.com", host: "https://robinhoodchain.blockscout.com", explorer: "https://robinhoodchain.blockscout.com", native: "ETH" },
    { id: "polygon", name: "Polygon", chainId: "137", rpc: "https://polygon-bor.publicnode.com", host: "https://polygon.blockscout.com", explorer: "https://polygonscan.com", native: "POL" },
    { id: "hyperliquid", name: "Hyperliquid", chainId: "999", rpc: "https://rpc.hyperliquid.xyz/evm", explorer: "https://app.hyperliquid.xyz", native: "HYPE" },
    { id: "base", name: "Base", chainId: "8453", rpc: "https://base.publicnode.com", host: "https://base.blockscout.com", explorer: "https://basescan.org", native: "ETH" },
    { id: "optimism", name: "Optimism", chainId: "10", rpc: "https://optimism.publicnode.com", host: "https://optimism.blockscout.com", explorer: "https://optimistic.etherscan.io", native: "ETH" },
    { id: "bsc", name: "BNB Chain", chainId: "56", rpc: "https://bsc.publicnode.com", host: "https://bsc.blockscout.com", explorer: "https://bscscan.com", native: "BNB" },
  ];

  // TEMPORARY STUB — full component body will be restored in next commit if truncated
  useEffect(() => { if (address) setActiveWallet(address); }, [address]);
  useEffect(() => {
    if (!activeWallet) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (customChains.length) params.set("chains", JSON.stringify(customChains));
    if (savedTokens.length) params.set("tokens", JSON.stringify(savedTokens));
    const qs = params.toString() ? `?${params}` : "";
    fetch(`/api/onchain/${activeWallet}${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("fail");
        return res.json();
      })
      .then((json: Footprint) => {
        if (cancelled) return;
        setData(json);
        const preferred = [...(json.chains || [])]
          .filter((c) => c.txCount > 0 || c.transferCount > 0 || c.imported || Number(c.balance) > 0)
          .sort((a, b) => b.txCount - a.txCount)[0];
        if (preferred) setChainId(preferred.id);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError("stats-problem");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeWallet, customChains, savedTokens, reloadTick]);

  const selected = data?.chains.find((c) => c.id === chainId) || data?.chains[0] || null;

  if (loading) return <div className="card p-4 text-sm"><LatticeLoader /> Loading onchain…</div>;
  if (error) return <div className="card p-4 text-sm text-foreground-muted">Could not load onchain stats. <button type="button" className="underline" onClick={() => setReloadTick((n) => n + 1)}>Retry</button></div>;
  if (!data) return <div className="card p-4 text-sm text-foreground-subtle">No onchain data.</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(data.chains || []).map((c) => (
          <button key={c.id} type="button" onClick={() => setChainId(c.id)} className={`rounded-full border px-3 py-1 text-xs ${chainId === c.id ? "border-primary text-primary" : "border-border text-foreground-muted"}`}>
            {c.name}
          </button>
        ))}
      </div>
      {selected && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Metric label="Interactions" value={selected.txCount.toLocaleString()} />
          <Metric label="Volume" value={usd(selected.volumeUsd)} />
          <Metric label="Fees" value={usd(selected.feesUsd)} />
          <Metric label="Tokens" value={selected.uniqueTokens.toLocaleString()} />
          <Metric label="Transfers" value={selected.transferCount.toLocaleString()} />
          <Metric label="Last activity" value={timeAgo(selected.lastTx)} />
          <Metric label="Balance" value={`${selected.balance} ${selected.nativeSymbol}`} />
          <Metric label="USD" value={usd(selected.nativeUsd)} />
          <Metric label="Active days" value={selected.activeDays.toLocaleString()} />
        </div>
      )}
      {selected && (selected.activityDays?.length ?? 0) > 0 && (
        <ActivityHeatmap days={selected.activityDays} counts={selected.activityCounts} />
      )}
      <p className="text-xs text-foreground-subtle">Full workspace UI is being restored; chain stats load from the live API above.</p>
    </div>
  );
}
