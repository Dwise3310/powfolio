import {
  type CustomChainInput,
  type ImportedTokenRef,
  type OnchainChain,
  type OnchainFootprint,
  type OnchainToken,
  getJson,
  getPagedItems,
  isAddress,
  formatUnits,
  toNumber,
} from "@/lib/onchain";
import { hydrateCustomChain, resolveBlockscoutHost } from "@/lib/blockscout-host";
import { nativePriceUsd, rpcCall } from "@/lib/chain-rpc";

const CHAIN_BUDGET_MS = 12000;
const ZERO = "0x0000000000000000000000000000000000000000";

function num(v: unknown): number {
  const n = typeof v === "number" ? v : toNumber(v as string | number | null | undefined);
  return Number.isFinite(n as number) ? (n as number) : 0;
}

function isSolanaAddress(value: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) && !value.startsWith("0x");
}

type TokenItem = {
  value?: string;
  token?: {
    address_hash?: string;
    symbol?: string;
    name?: string;
    decimals?: string;
    exchange_rate?: string | number | null;
    type?: string;
  };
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
  created_contract?: { hash?: string } | null;
  transaction_types?: string[] | null;
};

type TransferItem = {
  timestamp?: string;
  total?: { value?: string; decimals?: string; token_id?: string };
  token?: { address_hash?: string; symbol?: string; name?: string; type?: string };
  from?: { hash?: string } | null;
  to?: { hash?: string } | null;
  type?: string;
  token_id?: string;
};

type NftItem = {
  token?: { address_hash?: string; name?: string; symbol?: string; type?: string };
  id?: string;
  image_url?: string | null;
  media_url?: string | null;
  metadata?: { name?: string; image?: string; image_url?: string } | null;
};

function tokenHref(host: string, contract: string) {
  const base = (host || "").replace(/\/$/, "");
  if (!base) return `https://etherscan.io/token/${contract}`;
  return `${base}/token/${contract}`;
}

function emptyChain(base: Partial<OnchainChain> & { id: string; name: string }): OnchainChain {
  return {
    id: base.id,
    name: base.name,
    explorer: base.explorer || "",
    balance: base.balance || "0",
    nativeSymbol: base.nativeSymbol || "ETH",
    nativeUsd: base.nativeUsd ?? 0,
    txCount: base.txCount ?? 0,
    transferCount: base.transferCount ?? 0,
    tokenCount: base.tokenCount ?? 0,
    valuedTokenCount: base.valuedTokenCount ?? 0,
    uniqueContracts: base.uniqueContracts ?? 0,
    uniqueTokens: base.uniqueTokens ?? 0,
    tokenTrades: base.tokenTrades ?? 0,
    nftMints: base.nftMints ?? 0,
    contractsDeployed: base.contractsDeployed ?? 0,
    volumeUsd: base.volumeUsd ?? 0,
    feesUsd: base.feesUsd ?? 0,
    lastTx: base.lastTx ?? null,
    firstTx: base.firstTx ?? null,
    walletAgeDays: base.walletAgeDays ?? 0,
    activeDays: base.activeDays ?? 0,
    activeWeeks: base.activeWeeks ?? 0,
    activeMonths: base.activeMonths ?? 0,
    activityDays: base.activityDays ?? [],
    activityCounts: base.activityCounts ?? {},
    activityKinds: base.activityKinds ?? {},
    activityMethods: base.activityMethods ?? {},
    hasHoldings: base.hasHoldings ?? false,
    interacted: base.interacted ?? false,
    imported: !!base.imported,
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

export function deriveActivity(stamps: string[]) {
  const days = new Set<string>();
  const counts: Record<string, number> = {};
  for (const raw of stamps) {
    if (!raw) continue;
    const day = raw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    days.add(day);
    counts[day] = (counts[day] || 0) + 1;
  }
  const sorted = [...days].sort();
  return {
    activityDays: sorted,
    activityCounts: counts,
    activeDays: sorted.length,
    activeWeeks: new Set(sorted.map((d) => d.slice(0, 7))).size,
    activeMonths: new Set(sorted.map((d) => d.slice(0, 7))).size,
  };
}

export function applyActivity(chain: OnchainChain, stamps: string[]) {
  const act = deriveActivity(stamps);
  chain.activityDays = act.activityDays;
  chain.activityCounts = { ...(chain.activityCounts || {}), ...act.activityCounts };
  for (const [day, n] of Object.entries(act.activityCounts)) {
    chain.activityCounts[day] = Math.max(chain.activityCounts[day] || 0, n);
  }
  chain.activityDays = [...new Set([...(chain.activityDays || []), ...act.activityDays])].sort();
  chain.activeDays = chain.activityDays.length;
  chain.activeWeeks = new Set(chain.activityDays.map((d) => d.slice(0, 7))).size;
  chain.activeMonths = new Set(chain.activityDays.map((d) => d.slice(0, 7))).size;
}

export function countNfts(transfers: TransferItem[], nftItems: NftItem[], address: string) {
  void address;
  let mints = 0;
  for (const tr of transfers) {
    const type = `${tr.token?.type || ""} ${tr.type || ""}`.toUpperCase();
    if (!(type.includes("721") || type.includes("1155") || type.includes("NFT"))) continue;
    const from = (tr.from?.hash || "").toLowerCase();
    if (from === ZERO || /mint/i.test(tr.type || "")) mints += 1;
  }
  return Math.max(mints, Array.isArray(nftItems) ? nftItems.length : 0);
}

export function sumNativeFlow(txs: TxItem[]) {
  let volumeNative = 0;
  let feesNative = 0;
  for (const t of txs) {
    volumeNative += num(formatUnits(t.value || "0", 18));
    feesNative += num(formatUnits(t.fee?.value || "0", 18));
  }
  return { volumeNative, feesNative };
}

async function solanaRpc(rpc: string, method: string, params: unknown[]) {
  try {
    const res = await fetch(rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: unknown };
    return json.result ?? null;
  } catch {
    return null;
  }
}

async function loadSolanaChain(
  address: string,
  rpc: string,
  imported: boolean
): Promise<OnchainChain> {
  const chain = emptyChain({
    id: "solana",
    name: "Solana",
    nativeSymbol: "SOL",
    explorer: `https://solscan.io/account/${address}`,
    imported,
  });
  if (!isSolanaAddress(address)) return chain;

  const rate = num(await withBudget(nativePriceUsd("SOL"), 0, 4000));
  const [balRes, sigs] = await Promise.all([
    solanaRpc(rpc, "getBalance", [address]),
    solanaRpc(rpc, "getSignaturesForAddress", [address, { limit: 50 }]),
  ]);

  const lamports =
    typeof balRes === "object" && balRes && "value" in (balRes as object)
      ? Number((balRes as { value?: number }).value || 0)
      : typeof balRes === "number"
        ? balRes
        : 0;
  const sol = lamports / 1e9;
  chain.balance = String(sol);
  chain.nativeUsd = sol * rate;
  chain.hasHoldings = sol > 0;

  const list = Array.isArray(sigs) ? sigs : [];
  chain.txCount = list.length;
  chain.transferCount = list.length;
  const stamps: string[] = [];
  for (const s of list as Array<{ blockTime?: number | null }>) {
    if (s?.blockTime) stamps.push(new Date(s.blockTime * 1000).toISOString());
  }
  if (stamps.length) {
    chain.firstTx = stamps[stamps.length - 1] || null;
    chain.lastTx = stamps[0] || null;
    if (chain.firstTx) {
      chain.walletAgeDays = Math.max(
        1,
        Math.round((Date.now() - new Date(chain.firstTx).getTime()) / 86400000)
      );
    }
    applyActivity(chain, stamps);
  }
  chain.interacted = chain.txCount > 0 || chain.hasHoldings || imported;
  return chain;
}

type Preset = {
  id: string;
  name: string;
  host: string;
  native: string;
  chainId?: number;
  rpc?: string;
  imported?: boolean;
  kind?: "evm" | "solana";
};

export async function loadOnchainFootprintFast(
  address: string,
  customChains: CustomChainInput[] = [],
  importedTokens: ImportedTokenRef[] = [],
  opts: { deep?: boolean } = {}
): Promise<OnchainFootprint | null> {
  const addr = address.trim();
  const evm = isAddress(addr);
  const sol = isSolanaAddress(addr);
  if (!evm && !sol) return null;

  const custom = (customChains || []).map(hydrateCustomChain);
  const imported = importedTokens || [];

  const presets: Preset[] = evm
    ? [
        { id: "ethereum", name: "Ethereum", host: "https://eth.blockscout.com", native: "ETH", chainId: 1 },
        { id: "base", name: "Base", host: "https://base.blockscout.com", native: "ETH", chainId: 8453 },
        { id: "arbitrum", name: "Arbitrum", host: "https://arbitrum.blockscout.com", native: "ETH", chainId: 42161 },
        { id: "optimism", name: "Optimism", host: "https://optimism.blockscout.com", native: "ETH", chainId: 10 },
        { id: "polygon", name: "Polygon", host: "https://polygon.blockscout.com", native: "POL", chainId: 137 },
        { id: "bsc", name: "BNB Chain", host: "https://bsc.blockscout.com", native: "BNB", chainId: 56 },
      ]
    : [];

  for (const c of custom) {
    const id = (c.id || c.name || "custom").toLowerCase().replace(/\s+/g, "-");
    const isSolChain = /solana/i.test(c.name || "") || id === "solana";
    if (isSolChain) {
      if (presets.some((p) => p.id === "solana")) continue;
      presets.push({
        id: "solana",
        name: "Solana",
        host: "",
        native: "SOL",
        rpc: c.rpc || "https://api.mainnet-beta.solana.com",
        imported: true,
        kind: "solana",
      });
      continue;
    }
    if (!evm) continue;
    if (!c.rpc && !c.host && !resolveBlockscoutHost(c)) continue;
    if (presets.some((p) => p.id === id || p.chainId === Number(c.chainId || -1))) {
      // Upgrade existing preset with user RPC if missing
      const hit = presets.find((p) => p.id === id || p.chainId === Number(c.chainId || -1));
      if (hit && c.rpc) hit.rpc = c.rpc;
      continue;
    }
    const host = resolveBlockscoutHost(c) || (c.host || "").replace(/\/$/, "");
    presets.push({
      id,
      name: c.name || id,
      host,
      native: c.native || "ETH",
      chainId: c.chainId,
      rpc: c.rpc,
      imported: true,
      kind: "evm",
    });
  }

  // Auto-include Solana row when address is base58 even without custom entry
  if (sol && !presets.some((p) => p.id === "solana")) {
    presets.push({
      id: "solana",
      name: "Solana",
      host: "",
      native: "SOL",
      rpc: "https://api.mainnet-beta.solana.com",
      kind: "solana",
    });
  }

  const chains: OnchainChain[] = [];
  const tokens: OnchainToken[] = [];
  let totalTx = 0;
  let totalTransfers = 0;
  let totalValueUsd = 0;

  await Promise.all(
    presets.map(async (preset) => {
      if (preset.kind === "solana" || preset.id === "solana") {
        const solChain = await loadSolanaChain(
          addr,
          preset.rpc || "https://api.mainnet-beta.solana.com",
          !!preset.imported
        );
        totalTx += solChain.txCount;
        totalTransfers += solChain.transferCount;
        totalValueUsd += num(solChain.nativeUsd);
        chains.push(solChain);
        return;
      }

      if (!evm) return;

      const host = preset.host;
      const chain = emptyChain({
        id: preset.id,
        name: preset.name,
        nativeSymbol: preset.native,
        explorer: host ? `${host}/address/` : preset.rpc ? "" : "",
        imported: !!preset.imported,
      });

      try {
        const [addrInfo, counters, tokenBals, txPage, xferPage, nftPage] = await withBudget(
          Promise.all([
            host
              ? (getJson(`${host}/api/v2/addresses/${addr}`, 8000) as Promise<{
                  coin_balance?: string;
                  exchange_rate?: string | number | null;
                } | null>)
              : Promise.resolve(null),
            host
              ? (getJson(`${host}/api/v2/addresses/${addr}/counters`, 8000) as Promise<{
                  transactions_count?: string;
                  token_transfers_count?: string;
                } | null>)
              : Promise.resolve(null),
            host
              ? (getJson(`${host}/api/v2/addresses/${addr}/token-balances`, 8000) as Promise<
                  TokenItem[] | null
                >)
              : Promise.resolve(null),
            host ? getJson(`${host}/api/v2/addresses/${addr}/transactions`, 8000) : Promise.resolve(null),
            host
              ? getJson(`${host}/api/v2/addresses/${addr}/token-transfers`, 8000)
              : Promise.resolve(null),
            host ? getJson(`${host}/api/v2/addresses/${addr}/nft`, 8000) : Promise.resolve(null),
          ]),
          [null, null, null, null, null, null] as const
        );

        // RPC fallback when Blockscout is empty / missing (external chains)
        if (preset.rpc && isAddress(addr)) {
          const needRpc =
            !addrInfo?.coin_balance ||
            !counters ||
            Number(counters.transactions_count || 0) === 0;
          if (needRpc) {
            const [balHex, nonceHex] = await Promise.all([
              rpcCall(preset.rpc, "eth_getBalance", [addr, "latest"]),
              rpcCall(preset.rpc, "eth_getTransactionCount", [addr, "latest"]),
            ]);
            if (typeof balHex === "string") {
              try {
                const bal = formatUnits(BigInt(balHex).toString(), 18);
                if (num(bal) > num(chain.balance)) chain.balance = bal;
              } catch {
                /* ignore */
              }
            }
            if (typeof nonceHex === "string") {
              try {
                chain.txCount = Math.max(chain.txCount, Number(BigInt(nonceHex)));
              } catch {
                /* ignore */
              }
            }
          }
        }

        const nativeRate = num(await withBudget(nativePriceUsd(preset.native), 0, 4000));

        if (addrInfo?.coin_balance) {
          const bal = formatUnits(addrInfo.coin_balance, 18);
          chain.balance = bal;
          const rate = num(toNumber(addrInfo.exchange_rate)) || nativeRate;
          chain.nativeUsd = num(bal) * rate;
        } else if (num(chain.balance) > 0 && nativeRate > 0) {
          chain.nativeUsd = num(chain.balance) * nativeRate;
        }

        if (counters) {
          chain.txCount = Math.max(chain.txCount, Number(counters.transactions_count || 0) || 0);
          chain.transferCount = Number(counters.token_transfers_count || 0) || 0;
        }

        // Polygon / sparse explorers: page more txs when counters blank
        let txs: TxItem[] = Array.isArray((txPage as any)?.items) ? (txPage as any).items : [];
        if (host && (chain.txCount === 0 || txs.length < 10)) {
          const paged = await withBudget(
            getPagedItems<TxItem>(`${host}/api/v2/addresses/${addr}/transactions`, 3),
            [] as TxItem[],
            7000
          );
          if (paged.length > txs.length) txs = paged;
        }

        const transfers: TransferItem[] = Array.isArray((xferPage as any)?.items)
          ? (xferPage as any).items
          : [];
        const nfts: NftItem[] = Array.isArray((nftPage as any)?.items)
          ? (nftPage as any).items
          : Array.isArray(nftPage)
            ? (nftPage as NftItem[])
            : [];

        if (txs.length) {
          chain.txCount = Math.max(chain.txCount, txs.length);
          const first = txs[txs.length - 1]?.timestamp;
          const last = txs[0]?.timestamp;
          chain.firstTx = first || null;
          chain.lastTx = last || null;
          if (first) {
            const age = Math.floor((Date.now() - new Date(first).getTime()) / 86400000);
            chain.walletAgeDays = age > 0 ? age : 0;
          }

          const contracts = new Set<string>();
          for (const t of txs) {
            if (t.to?.hash && t.to.hash !== ZERO) contracts.add(t.to.hash.toLowerCase());
          }
          chain.uniqueContracts = contracts.size;

          const flow = sumNativeFlow(txs);
          chain.volumeUsd = flow.volumeNative * nativeRate;
          chain.feesUsd = flow.feesNative * nativeRate;
        }

        const bals = Array.isArray(tokenBals) ? tokenBals : [];
        const tokenSet = new Set<string>();
        let valued = 0;
        for (const item of bals) {
          const tok = item.token;
          if (!tok?.address_hash) continue;
          const decimals = Number(tok.decimals || 18) || 18;
          const bal = formatUnits(item.value || "0", decimals);
          const rate = num(tok.exchange_rate);
          const usdVal = num(bal) * rate;
          const contract = tok.address_hash;
          tokenSet.add(contract.toLowerCase());
          if (usdVal >= 0.5) valued += 1;
          tokens.push({
            chainId: preset.id,
            chain: preset.name,
            contract,
            symbol: tok.symbol || "???",
            name: tok.name || tok.symbol || "Unknown",
            balance: bal,
            href: tokenHref(host, contract),
            usdValue: usdVal,
            isDust: usdVal > 0 && usdVal < 0.5,
          });
        }
        chain.uniqueTokens = tokenSet.size;
        chain.tokenCount = tokenSet.size;
        chain.valuedTokenCount = valued;
        chain.tokenTrades = transfers.length;
        chain.hasHoldings = num(chain.balance) > 0 || bals.length > 0;
        chain.nftMints = countNfts(transfers, nfts, addr);
        chain.interacted =
          chain.txCount > 0 || chain.transferCount > 0 || chain.hasHoldings || chain.imported;

        const stamps: string[] = [];
        for (const t of txs) if (t.timestamp) stamps.push(t.timestamp);
        for (const t of transfers) if (t.timestamp) stamps.push(t.timestamp);
        applyActivity(chain, stamps);

        if (opts.deep && host && chain.txCount > txs.length) {
          const extraTxs = await withBudget(
            getPagedItems<TxItem>(`${host}/api/v2/addresses/${addr}/transactions`, 4),
            [] as TxItem[],
            8000
          );
          if (extraTxs.length) {
            const all = [...txs, ...extraTxs];
            const flow = sumNativeFlow(all);
            chain.volumeUsd = flow.volumeNative * nativeRate;
            chain.feesUsd = flow.feesNative * nativeRate;
            applyActivity(
              chain,
              all.map((t) => t.timestamp || "").concat(transfers.map((t) => t.timestamp || ""))
            );
          }
        }

        totalTx += chain.txCount;
        totalTransfers += chain.transferCount;
        totalValueUsd += num(chain.nativeUsd);
        chains.push(chain);
      } catch {
        chains.push(chain);
      }
    })
  );

  void imported;
  totalValueUsd += tokens.reduce((s, t) => s + num(t.usdValue), 0);

  return {
    address: addr,
    ens: null,
    chains,
    tokens,
    protocols: [],
    totalTx,
    totalTransfers,
    activeChains: chains.filter((c) => c.interacted).length,
    holdingChains: chains.filter((c) => c.hasHoldings).length,
    totalVolumeUsd: chains.reduce((sum, c) => sum + num(c.volumeUsd), 0),
    totalFeesUsd: chains.reduce((sum, c) => sum + num(c.feesUsd), 0),
    totalValueUsd,
    explorers: evm
      ? [
          { label: "Etherscan", href: `https://etherscan.io/address/${addr}` },
          { label: "Arkham", href: `https://arkm.com/explorer/address/${addr}` },
          { label: "DeBank", href: `https://debank.com/profile/${addr}` },
        ]
      : [{ label: "Solscan", href: `https://solscan.io/account/${addr}` }],
  };
}
