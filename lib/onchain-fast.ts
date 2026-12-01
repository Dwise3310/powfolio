import { type DefiProtocol } from "@/lib/defi";
import {
  type CustomChainInput,
  type ImportedTokenRef,
  type OnchainChain,
  type OnchainFootprint,
  type OnchainToken,
  mergeChains,
  getJson,
  getPagedItems,
  isAddress,
  formatUnits,
  toNumber,
} from "@/lib/onchain";
import { nativePriceUsd, readErc20, rpcCall } from "@/lib/chain-rpc";

const CHAIN_BUDGET_MS = 12000;
const ZERO = "0x0000000000000000000000000000000000000000";

type TokenItem = {
  value?: string;
  token?: { address_hash?: string; symbol?: string; name?: string; decimals?: string; exchange_rate?: string | number | null; type?: string };
};

type TxItem = {
  value?: string;
  fee?: { value?: string };
  timestamp?: string;
  to?: { hash?: string } | null;
  from?: { hash?: string } | null;
  method?: string | null;
  result?: string;
  hash?: string;
};

type TransferItem = {
  timestamp?: string;
  total?: { value?: string; decimals?: string; token_id?: string };
  token?: { address_hash?: string; symbol?: string; name?: string; type?: string };
  from?: { hash?: string } | null;
  to?: { hash?: string } | null;
};

type NftItem = {
  token?: { address_hash?: string; name?: string; symbol?: string };
  id?: string;
  image_url?: string | null;
  media_url?: string | null;
  metadata?: { name?: string; image?: string; image_url?: string } | null;
};

function emptyChain(base: Partial<OnchainChain> & { id: string; name: string }): OnchainChain {
  return {
    id: base.id,
    name: base.name,
    balance: base.balance || "0",
    nativeSymbol: base.nativeSymbol || "ETH",
    nativeUsd: base.nativeUsd || 0,
    txCount: 0,
    transferCount: 0,
    uniqueContracts: 0,
    uniqueTokens: 0,
    tokenTrades: 0,
    nftMints: 0,
    contractsDeployed: 0,
    volumeUsd: 0,
    feesUsd: 0,
    lastTx: null,
    firstTx: null,
    walletAgeDays: 0,
    activeDays: 0,
    activeWeeks: 0,
    activeMonths: 0,
    activityDays: [],
    activityCounts: {},
    activityKinds: {},
    activityMethods: {},
    hasHoldings: false,
    imported: !!base.imported,
    ...base,
  };
}

async function withBudget<T>(task: Promise<T>, fallback: T, ms = CHAIN_BUDGET_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function deriveActivity(txs: TxItem[], transfers: TransferItem[]) {
  const days = new Set<string>();
  const counts: Record<string, number> = {};
  const kinds: Record<string, number> = {};
  const methods: Record<string, number> = {};
  for (const t of txs) {
    if (!t.timestamp) continue;
    const day = t.timestamp.slice(0, 10);
    days.add(day);
    counts[day] = (counts[day] || 0) + 1;
    const kind = t.method ? "contract" : "transfer";
    kinds[kind] = (kinds[kind] || 0) + 1;
    if (t.method) methods[t.method] = (methods[t.method] || 0) + 1;
  }
  for (const t of transfers) {
    if (!t.timestamp) continue;
    const day = t.timestamp.slice(0, 10);
    days.add(day);
    counts[day] = (counts[day] || 0) + 1;
    kinds["token"] = (kinds["token"] || 0) + 1;
  }
  const sorted = [...days].sort();
  return {
    activityDays: sorted,
    activityCounts: counts,
    activityKinds: kinds,
    activityMethods: methods,
    activeDays: sorted.length,
    activeWeeks: new Set(sorted.map((d) => d.slice(0, 7))).size,
    activeMonths: new Set(sorted.map((d) => d.slice(0, 7))).size,
  };
}

function applyActivity(chain: OnchainChain, act: ReturnType<typeof deriveActivity>) {
  chain.activityDays = act.activityDays;
  chain.activityCounts = act.activityCounts;
  chain.activityKinds = act.activityKinds;
  chain.activityMethods = act.activityMethods;
  chain.activeDays = act.activeDays;
  chain.activeWeeks = act.activeWeeks;
  chain.activeMonths = act.activeMonths;
}

export async function buildFastFootprint(
  address: string,
  opts: {
    customChains?: CustomChainInput[];
    importedTokens?: ImportedTokenRef[];
    deep?: boolean;
  } = {}
): Promise<OnchainFootprint> {
  if (!isAddress(address)) {
    return {
      address,
      ens: null,
      chains: [],
      tokens: [],
      totalTx: 0,
      totalValueUsd: 0,
      totalFeesUsd: 0,
      explorers: [],
    };
  }

  const custom = opts.customChains || [];
  const imported = opts.importedTokens || [];

  // Core EVM chains with Blockscout-compatible explorers
  const presets: Array<{ id: string; name: string; host: string; native: string; chainId?: number }> = [
    { id: "ethereum", name: "Ethereum", host: "https://eth.blockscout.com", native: "ETH", chainId: 1 },
    { id: "base", name: "Base", host: "https://base.blockscout.com", native: "ETH", chainId: 8453 },
    { id: "arbitrum", name: "Arbitrum", host: "https://arbitrum.blockscout.com", native: "ETH", chainId: 42161 },
    { id: "optimism", name: "Optimism", host: "https://optimism.blockscout.com", native: "ETH", chainId: 10 },
    { id: "polygon", name: "Polygon", host: "https://polygon.blockscout.com", native: "POL", chainId: 137 },
    { id: "bsc", name: "BNB Chain", host: "https://bsc.blockscout.com", native: "BNB", chainId: 56 },
  ];

  for (const c of custom) {
    if (!c.rpc && !c.host) continue;
    const id = (c.id || c.name || "custom").toLowerCase().replace(/\s+/g, "-");
    if (presets.some((p) => p.id === id)) continue;
    presets.push({
      id,
      name: c.name || id,
      host: (c.host || "").replace(/\/$/, ""),
      native: c.native || "ETH",
      chainId: c.chainId,
    });
  }

  const chains: OnchainChain[] = [];
  const tokens: OnchainToken[] = [];
  let totalTx = 0;
  let totalValueUsd = 0;

  await Promise.all(
    presets.map(async (preset) => {
      const host = preset.host;
      const chain = emptyChain({ id: preset.id, name: preset.name, nativeSymbol: preset.native });

      try {
        const [addrInfo, counters, tokenBals, txPage, xferPage, nftPage] = await withBudget(
          Promise.all([
            host
              ? (getJson(`${host}/api/v2/addresses/${address}`, 8000) as Promise<{
                  coin_balance?: string;
                  exchange_rate?: string | number | null;
                } | null>)
              : Promise.resolve(null),
            host
              ? (getJson(`${host}/api/v2/addresses/${address}/counters`, 8000) as Promise<{
                  transactions_count?: string;
                  token_transfers_count?: string;
                  gas_usage_count?: string;
                } | null>)
              : Promise.resolve(null),
            host
              ? (getJson(`${host}/api/v2/addresses/${address}/token-balances`, 8000) as Promise<TokenItem[] | null>)
              : Promise.resolve(null),
            host ? getJson(`${host}/api/v2/addresses/${address}/transactions`, 8000) : Promise.resolve(null),
            host ? getJson(`${host}/api/v2/addresses/${address}/token-transfers`, 8000) : Promise.resolve(null),
            host ? getJson(`${host}/api/v2/addresses/${address}/nft`, 8000) : Promise.resolve(null),
          ]),
          [null, null, null, null, null, null] as const
        );

        const nativeRate = await withBudget(nativePriceUsd(preset.native), 0, 4000);

        if (addrInfo?.coin_balance) {
          const bal = formatUnits(addrInfo.coin_balance, 18);
          chain.balance = bal;
          const rate = toNumber(addrInfo.exchange_rate) || nativeRate;
          chain.nativeUsd = toNumber(bal) * rate;
        }

        if (counters) {
          chain.txCount = Number(counters.transactions_count || 0) || 0;
          chain.transferCount = Number(counters.token_transfers_count || 0) || 0;
        }

        const txs: TxItem[] = Array.isArray((txPage as any)?.items) ? (txPage as any).items : [];
        const transfers: TransferItem[] = Array.isArray((xferPage as any)?.items) ? (xferPage as any).items : [];
        const nfts: NftItem[] = Array.isArray((nftPage as any)?.items) ? (nftPage as any).items : [];

        if (txs.length) {
          const first = txs[txs.length - 1]?.timestamp;
          const last = txs[0]?.timestamp;
          chain.firstTx = first || null;
          chain.lastTx = last || null;
          if (first) {
            const age = Math.floor((Date.now() - new Date(first).getTime()) / 86400000);
            chain.walletAgeDays = age > 0 ? age : 0;
          }

          // volume + fees from sampled txs
          let volumeNative = 0;
          let feesNative = 0;
          const contracts = new Set<string>();
          for (const t of txs) {
            volumeNative += toNumber(formatUnits(t.value || "0", 18));
            feesNative += toNumber(formatUnits(t.fee?.value || "0", 18));
            if (t.to?.hash && t.to.hash !== ZERO) contracts.add(t.to.hash.toLowerCase());
            if (t.method) contracts.add((t.to?.hash || "").toLowerCase());
          }
          chain.uniqueContracts = contracts.size;
          chain.volumeUsd = volumeNative * nativeRate;
          chain.feesUsd = feesNative * nativeRate;
        }

        // token balances
        const bals = Array.isArray(tokenBals) ? tokenBals : [];
        const tokenSet = new Set<string>();
        for (const item of bals) {
          const tok = item.token;
          if (!tok?.address_hash) continue;
          const decimals = Number(tok.decimals || 18) || 18;
          const bal = formatUnits(item.value || "0", decimals);
          const rate = toNumber(tok.exchange_rate);
          const usdVal = toNumber(bal) * rate;
          tokenSet.add(tok.address_hash.toLowerCase());
          tokens.push({
            chainId: preset.id,
            chain: preset.name,
            contract: tok.address_hash,
            symbol: tok.symbol || "???",
            name: tok.name || tok.symbol || "Unknown",
            balance: bal,
            usdValue: usdVal,
            isDust: usdVal > 0 && usdVal < 0.5,
            decimals,
          });
        }
        chain.uniqueTokens = tokenSet.size;
        chain.tokenTrades = transfers.length;
        chain.hasHoldings = toNumber(chain.balance) > 0 || bals.length > 0;

        // activity from sample
        const act = deriveActivity(txs, transfers);
        applyActivity(chain, act);

        // optional deeper page if requested and budget remains
        if (opts.deep && host && chain.txCount > txs.length) {
          const extraTxs = await withBudget(
            getPagedItems<TxItem>(`${host}/api/v2/addresses/${address}/transactions`, 2, 8000),
            [] as TxItem[],
            6000
          );
          if (extraTxs.length) {
            const all = [...txs, ...extraTxs];
            const act2 = deriveActivity(all, transfers);
            applyActivity(chain, act2);
            let feesUsd = 0;
            let volumeUsd = 0;
            for (const t of all) {
              const flow = {
                valueNative: toNumber(formatUnits(t.value || "0", 18)),
                feesNative: toNumber(formatUnits(t.fee?.value || "0", 18)),
              };
              volumeUsd += flow.valueNative * nativeRate;
              feesUsd += flow.feesNative * nativeRate;
            }
            chain.volumeUsd = volumeUsd;
            chain.feesUsd = feesUsd;
          }
        }

        totalTx += chain.txCount;
        totalValueUsd += chain.nativeUsd || 0;
        chains.push(chain);
      } catch {
        // keep empty chain so selector still has the network
        chains.push(chain);
      }
    })
  );

  // imported token lookups (best-effort, short timeout)
  for (const ref of imported) {
    try {
      const preset = presets.find((p) => p.id === ref.chainId);
      if (!preset) continue;
      // already have from balances? skip
      if (tokens.some((t) => t.chainId === ref.chainId && t.contract?.toLowerCase() === ref.contract.toLowerCase())) continue;
    } catch {
      /* ignore */
    }
  }

  totalValueUsd += tokens.reduce((s, t) => s + (t.usdValue || 0), 0);

  return {
    address,
    ens: null,
    chains: mergeChains(chains),
    tokens,
    totalTx,
    totalFeesUsd: chains.reduce((sum, c) => sum + (c.feesUsd || 0), 0),
    totalValueUsd,
    explorers: [
      { label: "Etherscan", href: `https://etherscan.io/address/${address}` },
      { label: "Arkham", href: `https://arkm.com/explorer/address/${address}` },
      { label: "DeBank", href: `https://debank.com/profile/${address}` },
    ],
  };
}
