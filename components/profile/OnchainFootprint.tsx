"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  CustomChainInput,
  ImportedTokenRef,
  OnchainChain,
  OnchainFootprint as Footprint,
  OnchainToken,
} from "@/lib/onchain";
import ActivityHeatmap from "@/components/profile/ActivityHeatmap";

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

function isSolanaAddr(value: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim()) && !value.startsWith("0x");
}

function zkSlug(chain: { id: string; name: string } | null) {
  if (!chain) return "ethereum";
  const map: Record<string, string> = {
    eth: "ethereum",
    ethereum: "ethereum",
    polygon: "polygon",
    base: "base",
    arbitrum: "arbitrum",
    arb: "arbitrum",
    optimism: "optimism",
    op: "optimism",
    bsc: "bsc",
    kiichain: "kiichain",
  };
  return map[chain.id] || map[chain.name.toLowerCase()] || chain.id || "ethereum";
}

function viewOnLinks(address: string, chain: { id: string; name: string } | null) {
  const addr = address.trim();
  if (isSolanaAddr(addr)) {
    return [{ label: "Solscan", href: `https://solscan.io/account/${addr}` }];
  }
  return [
    { label: "Etherscan", href: `https://etherscan.io/address/${addr}` },
    { label: "Arkham", href: `https://platform.arkhamintelligence.com/explorer/address/${addr}` },
    { label: "DeBank", href: `https://debank.com/profile/${addr}` },
    { label: "zkCodex", href: `https://zkcodex.com/${zkSlug(chain)}/${addr}` },
  ];
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-1">
      <p className="text-[10px] uppercase tracking-wide text-foreground-subtle">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums leading-none">{value}</p>
    </div>
  );
}

function OnchainLoadBar({ active }: { active: boolean }) {
  const [pct, setPct] = useState(8);
  useEffect(() => {
    if (!active) {
      setPct(100);
      return;
    }
    setPct(8);
    const start = performance.now();
    const duration = 1100;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 2.4);
      setPct(8 + eased * 84);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hold = window.setInterval(() => {
      setPct((p) => (p < 94 ? Math.min(94, p + 0.4) : p));
    }, 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(hold);
    };
  }, [active]);

  return (
    <div className="card space-y-3 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">Reading onchain footprint</p>
        <span className="text-[11px] tabular-nums text-foreground-subtle">{Math.round(pct)}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/80">
        <div className="h-full rounded-full bg-primary transition-[width] duration-150 ease-out" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-[11px] text-foreground-subtle">Pulling balances, activity and tokens across chains…</p>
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
  const [chainId, setChainId] = useState("");
  const [visibleIds, setVisibleIds] = useState<string[] | null>(publicChainIds);
  const [savedTokens, setSavedTokens] = useState<ImportedTokenRef[]>(importedTokens);
  const [reloadTick, setReloadTick] = useState(0);
  const [deepLoading, setDeepLoading] = useState(false);

  useEffect(() => setShowDust(showDustTokens), [showDustTokens]);
  useEffect(() => setVisibleIds(publicChainIds), [publicChainIds]);
  useEffect(() => setSavedTokens(importedTokens), [importedTokens]);
  useEffect(() => {
    if (address && !activeWallet) setActiveWallet(address);
  }, [address, activeWallet]);

  useEffect(() => {
    if (!activeWallet) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (customChains.length) params.set("chains", JSON.stringify(customChains));
    if (savedTokens.length) params.set("tokens", JSON.stringify(savedTokens));
    if (owner) params.set("live", "1");
    const qs = params.toString() ? `?${params.toString()}` : "";
    (async () => {
      try {
        const res = await fetch(`/api/onchain/${activeWallet}${qs}`, { signal: AbortSignal.timeout(28000) });
        if (!res.ok) throw new Error("fail");
        const json = (await res.json()) as Footprint;
        if (cancelled) return;
        setData(json);
        const preferred = [...(json.chains || [])]
          .filter((c) => c.txCount > 0 || c.transferCount > 0 || c.imported || Number(c.balance) > 0 || c.hasHoldings)
          .sort((a, b) => b.txCount - a.txCount || b.transferCount - a.transferCount)[0];
        if (preferred) setChainId(preferred.id);
        else if (json.chains?.[0]) setChainId(json.chains[0].id);
        setError(null);
      } catch {
        if (!cancelled) setError("stats-problem");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeWallet, customChains, savedTokens, reloadTick, owner]);

  useEffect(() => {
    if (!activeWallet || !chainId || !data) return;
    const current = data.chains.find((c) => c.id === chainId);
    if (!current) return;
    if (/solana/i.test(current.name) || current.id === "solana") return;
    const counts = current.activityCounts || {};
    const sampled = Object.values(counts).reduce((sum, n) => sum + n, 0);
    if (sampled >= Math.min(current.txCount || 0, 40) && Object.keys(counts).length > 0) return;
    let cancelled = false;
    setDeepLoading(true);
    const params = new URLSearchParams({ chain: chainId });
    if (customChains.length) params.set("chains", JSON.stringify(customChains));
    fetch(`/api/onchain/${activeWallet}/deep?${params.toString()}`)
      .then(async (res) => (res.ok ? ((await res.json()) as { chain?: OnchainChain }) : null))
      .then((json) => {
        if (cancelled || !json?.chain) return;
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            chains: prev.chains.map((c) => {
              if (c.id !== json.chain!.id) return c;
              const next = json.chain!;
              return {
                ...c,
                activityDays: [...new Set([...(c.activityDays || []), ...(next.activityDays || [])])].sort(),
                activityCounts: { ...(c.activityCounts || {}), ...(next.activityCounts || {}) },
                activityKinds: { ...(c.activityKinds || {}), ...(next.activityKinds || {}) },
                activityMethods: { ...(c.activityMethods || {}), ...(next.activityMethods || {}) },
                txCount: Math.max(c.txCount || 0, next.txCount || 0),
                uniqueContracts: Math.max(c.uniqueContracts || 0, next.uniqueContracts || 0),
                uniqueTokens: Math.max(c.uniqueTokens || 0, next.uniqueTokens || 0),
                tokenTrades: Math.max(c.tokenTrades || 0, next.tokenTrades || 0),
                transferCount: Math.max(c.transferCount || 0, next.transferCount || 0),
                volumeUsd: Math.max(c.volumeUsd || 0, next.volumeUsd || 0),
                feesUsd: Math.max(c.feesUsd || 0, next.feesUsd || 0),
                firstTx: c.firstTx || next.firstTx,
                lastTx: next.lastTx || c.lastTx,
                walletAgeDays: Math.max(c.walletAgeDays || 0, next.walletAgeDays || 0),
                activeDays: Math.max(c.activeDays || 0, next.activeDays || 0),
                activeWeeks: Math.max(c.activeWeeks || 0, next.activeWeeks || 0),
                activeMonths: Math.max(c.activeMonths || 0, next.activeMonths || 0),
              };
            }),
          };
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setDeepLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeWallet, chainId, customChains, data?.address]);

  const interacted = useMemo(
    () =>
      data?.chains.filter(
        (c) =>
          c.txCount > 0 ||
          c.transferCount > 0 ||
          c.imported ||
          Number(c.balance) > 0 ||
          c.hasHoldings ||
          customChains.some((x) => (x.name || "").toLowerCase() === c.name.toLowerCase())
      ) ??
      data?.chains ??
      [],
    [data, customChains]
  );
  const publicList = useMemo(() => {
    if (!visibleIds || visibleIds.length === 0) return interacted;
    const filtered = interacted.filter((c) => visibleIds.includes(c.id));
    return filtered.length ? filtered : interacted.slice(0, 1);
  }, [interacted, visibleIds]);
  const shownChains = owner ? interacted : publicList;
  const selected = useMemo(() => {
    if (!data || !chainId) return null;
    return data.chains.find((c) => c.id === chainId) || null;
  }, [data, chainId]);
  useEffect(() => {
    if (!shownChains.length) return;
    if (!shownChains.some((c) => c.id === chainId)) setChainId(shownChains[0].id);
  }, [shownChains, chainId]);
  const visibleTokens = useMemo(() => {
    if (!data) return [] as OnchainToken[];
    return data.tokens.filter((t) => {
      if (selected && t.chainId !== selected.id) return false;
      return !t.isDust || showDust;
    });
  }, [data, selected, showDust]);

  if (owner && !address && wallets.length === 0) {
    return (
      <div className="card p-3 sm:p-4 text-sm text-foreground-subtle">
        No wallet connected. Connect an EVM or Solana wallet in Profile to load onchain stats.
      </div>
    );
  }
  if (!owner && !address && wallets.length === 0) {
    return (
      <div className="card p-3 sm:p-4 text-sm text-foreground-subtle">No onchain data available for this profile yet.</div>
    );
  }
  if (loading) return <OnchainLoadBar active />;
  if (error) {
    return (
      <div className="card space-y-2 p-4 text-sm text-foreground-muted">
        <p>Could not load onchain stats.</p>
        <button type="button" className="btn-secondary text-xs w-fit" onClick={() => setReloadTick((n) => n + 1)}>
          Retry
        </button>
      </div>
    );
  }
  if (!data) return <div className="card p-4 text-sm text-foreground-subtle">No onchain data.</div>;

  const ens = data.ens || ensName;
  const metrics = selected
    ? [
        { label: "Interactions", value: selected.txCount.toLocaleString() },
        { label: "Volume", value: usd(selected.volumeUsd) },
        { label: "Contracts", value: selected.uniqueContracts.toLocaleString() },
        { label: "Fees", value: usd(selected.feesUsd) },
        { label: "Unique tokens", value: selected.uniqueTokens.toLocaleString() },
        { label: "Transfers", value: selected.transferCount.toLocaleString() },
        { label: "NFT mints", value: (selected.nftMints ?? 0).toLocaleString() },
        { label: `First txn on ${selected.name}`, value: selected.walletAgeDays ? `${selected.walletAgeDays}d ago` : "—" },
        { label: "Last activity", value: timeAgo(selected.lastTx) },
        { label: "Active days", value: selected.activeDays.toLocaleString() },
        { label: "Active weeks", value: selected.activeWeeks.toLocaleString() },
        { label: "Active months", value: selected.activeMonths.toLocaleString() },
      ]
    : [
        { label: "Interactions", value: (data.totalTx || 0).toLocaleString() },
        { label: "Portfolio", value: usd(data.totalValueUsd) },
        { label: "Chains", value: String(shownChains.length) },
      ];

  const explorers = viewOnLinks(activeWallet, selected);

  return (
    <div className="space-y-4">
      {wallets.length > 1 && (
        <div>
          <h3 className={HEADING}>Wallets</h3>
          <div className="flex flex-wrap gap-1.5">
            {wallets.map((w) => (
              <button
                key={w.address}
                type="button"
                onClick={() => setActiveWallet(w.address)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  activeWallet.toLowerCase() === w.address.toLowerCase()
                    ? "border-primary text-primary bg-primary/10"
                    : "border-border bg-surface-elevated"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className={HEADING}>Wallet</h3>
          {ens && <p className="text-sm font-medium text-foreground">{ens}</p>}
          <p className="font-mono text-xs text-foreground-muted break-all">{activeWallet}</p>
        </div>
        {shownChains.length > 0 && (
          <label className="flex min-w-[10rem] flex-col gap-1 text-[11px] text-foreground-subtle">
            <span className="uppercase tracking-wide">Chain</span>
            <select className="input text-sm py-1.5" value={chainId} onChange={(e) => setChainId(e.target.value)} aria-label="Select chain">
              {shownChains.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.txCount ? ` · ${c.txCount} tx` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {metrics.map((m) => (
          <Metric key={m.label} label={m.label} value={m.value} />
        ))}
      </div>

      {selected && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-foreground-muted">
            Balance{" "}
            <strong className="text-foreground">
              {selected.balance} {selected.nativeSymbol}
            </strong>
          </span>
          <span className="text-foreground-muted">
            ≈ <strong className="text-foreground">{usd(selected.nativeUsd)}</strong>
          </span>
        </div>
      )}

      <ActivityHeatmap
        key={selected?.id || "all"}
        days={selected?.activityDays || data.chains.flatMap((c) => c.activityDays || [])}
        methods={selected?.activityMethods || {}}
        counts={selected?.activityCounts}
        kinds={selected?.activityKinds}
        chainName={selected?.name}
        loading={deepLoading}
      />

      {visibleTokens.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className={HEADING}>Tokens</h3>
            {owner && (
              <button type="button" className="text-[11px] text-foreground-muted" onClick={() => setShowDust((v) => !v)}>
                {showDust ? "Hide dust" : "Show dust"}
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {visibleTokens.slice(0, 24).map((t) => (
              <a
                key={`${t.chainId}-${t.contract}`}
                href={t.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs hover:border-primary/40"
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium">{t.symbol}</span> <span className="text-foreground-subtle">{t.chain}</span>
                </span>
                <span className="shrink-0 tabular-nums text-foreground-muted">
                  {t.balance} · {usd(t.usdValue)}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}

      {owner && profileId && shownChains.length > 0 && (
        <div className="card space-y-2 p-3">
          <p className="text-xs font-medium">Public chain visibility</p>
          <div className="flex flex-wrap gap-1.5">
            {interacted.map((c) => {
              const on = !visibleIds || visibleIds.length === 0 || visibleIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`rounded-full border px-2.5 py-1 text-[11px] ${on ? "border-primary text-primary" : "border-border text-foreground-muted"}`}
                  onClick={async () => {
                    const current = visibleIds && visibleIds.length ? visibleIds : interacted.map((x) => x.id);
                    const next = on ? current.filter((id) => id !== c.id) : [...current, c.id];
                    if (next.length < 1) return;
                    setVisibleIds(next);
                    try {
                      await fetch("/api/profile/onchain-prefs", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ public_chain_ids: next }),
                      });
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-foreground-subtle">View on</span>
        {explorers.map((l) => (
          <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            {l.label}
          </a>
        ))}
        {arkhamUrl && !explorers.some((l) => l.label === "Arkham") && (
          <a href={arkhamUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            Arkham
          </a>
        )}
      </div>
    </div>
  );
}
