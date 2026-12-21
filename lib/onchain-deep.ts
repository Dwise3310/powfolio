import {
  type CustomChainInput,
  type OnchainChain,
  mergeChains,
  getPagedItems,
  getJson,
  toNumber,
} from "@/lib/onchain";
import { blockscoutHostFor } from "@/lib/blockscout-host";
import { nativePriceUsd } from "@/lib/chain-rpc";
import { normalizeExtraChains } from "@/lib/chain-enrich";
import { applyActivity, countNfts, sumNativeFlow } from "@/lib/onchain-fast";
import { classifyTransfer, classifyTx, mergeActivity, tallyActivity } from "@/lib/onchain-activity";

const DEEP_PAGES = 12;

type TxItem = {
  value?: string;
  fee?: { value?: string };
  timestamp?: string;
  to?: { hash?: string } | null;
  from?: { hash?: string } | null;
  method?: string | null;
  created_contract?: { hash?: string } | null;
  transaction_types?: string[] | null;
};

type TransferItem = {
  total?: { value?: string; token_id?: string };
  timestamp?: string;
  type?: string;
  token?: {
    decimals?: string;
    exchange_rate?: string | number | null;
    address_hash?: string;
    symbol?: string;
    type?: string;
  };
  from?: { hash?: string } | null;
  to?: { hash?: string } | null;
  token_id?: string;
};

type NftItem = {
  id?: string;
  token_type?: string;
  token?: { address_hash?: string; type?: string };
};

/** EVM chain ids for Etherscan V2 unified API (full history, not "recent only"). */
const CHAIN_IDS: Record<string, number> = {
  eth: 1,
  ethereum: 1,
  polygon: 137,
  base: 8453,
  arbitrum: 42161,
  arb: 42161,
  optimism: 10,
  op: 10,
  bsc: 56,
};

function hostFor(chain: OnchainChain, extra: CustomChainInput[]) {
  const merged = mergeChains(normalizeExtraChains(extra));
  const match = merged.find(
    (c) => c.id === chain.id || c.name.toLowerCase() === chain.name.toLowerCase()
  );
  return blockscoutHostFor({ ...chain, host: match?.host }, extra);
}

function mapScanRows(
  rows: Array<{
    timeStamp?: string;
    value?: string;
    gasUsed?: string;
    gasPrice?: string;
    to?: string;
    from?: string;
    methodId?: string;
    functionName?: string;
    contractAddress?: string;
  }>
): TxItem[] {
  return rows.map((row) => {
    const gasUsed = BigInt(row.gasUsed || "0");
    const gasPrice = BigInt(row.gasPrice || "0");
    const fee = (gasUsed * gasPrice).toString();
    const ts = row.timeStamp
      ? new Date(Number(row.timeStamp) * 1000).toISOString()
      : undefined;
    const method =
      row.functionName?.split("(")[0] ||
      (row.methodId && row.methodId !== "0x" ? row.methodId : null);
    return {
      value: row.value || "0",
      fee: { value: fee },
      timestamp: ts,
      to: row.to ? { hash: row.to } : null,
      from: row.from ? { hash: row.from } : null,
      method,
      created_contract: row.contractAddress ? { hash: row.contractAddress } : null,
    } as TxItem;
  });
}

/**
 * Full history via Etherscan V2 (requires ETHERSCAN_API_KEY on Vercel).
 * startblock=0 → genesis; offset=100 most recent page of that full range.
 */
async function scanTxList(chainKey: string, address: string): Promise<TxItem[]> {
  const chainId = CHAIN_IDS[chainKey.toLowerCase()];
  if (!chainId) return [];
  const key = process.env.ETHERSCAN_API_KEY || process.env.NEXT_PUBLIC_ETHERSCAN_API_KEY || "";
  if (!key) return [];

  const qs = new URLSearchParams({
    chainid: String(chainId),
    module: "account",
    action: "txlist",
    address,
    startblock: "0",
    endblock: "99999999",
    page: "1",
    offset: "100",
    sort: "desc",
    apikey: key,
  });
  const json = (await getJson(`https://api.etherscan.io/v2/api?${qs.toString()}`, 15000)) as {
    status?: string;
    result?: unknown;
  } | null;
  if (!json || !Array.isArray(json.result)) return [];
  return mapScanRows(json.result as Parameters<typeof mapScanRows>[0]);
}

export async function loadChainDeep(
  address: string,
  chain: OnchainChain,
  extra: CustomChainInput[] = []
): Promise<OnchainChain> {
  const host = hostFor(chain, extra);
  const next: OnchainChain = {
    ...chain,
    activityCounts: { ...(chain.activityCounts || {}) },
    activityKinds: { ...(chain.activityKinds || {}) },
    activityMethods: { ...(chain.activityMethods || {}) },
    activityDays: [...(chain.activityDays || [])],
  } as OnchainChain;

  const [rate, blockscoutTxs, transfers, nftJson] = await Promise.all([
    nativePriceUsd(next.nativeSymbol),
    host
      ? getPagedItems<TxItem>(`${host}/api/v2/addresses/${address}/transactions`, DEEP_PAGES)
      : Promise.resolve([] as TxItem[]),
    host
      ? getPagedItems<TransferItem>(`${host}/api/v2/addresses/${address}/token-transfers`, 4)
      : Promise.resolve([] as TransferItem[]),
    host ? getJson(`${host}/api/v2/addresses/${address}/nft`, 4000) : Promise.resolve(null),
  ]);

  let txs = blockscoutTxs;
  // Always try Etherscan V2 when Blockscout is empty (general EVM path: eth, polygon, base, arb, op, bsc)
  if (txs.length === 0) {
    const keys = [chain.id, chain.name.replace(/\s+/g, "").toLowerCase()];
    for (const k of keys) {
      const alt = await scanTxList(k, address);
      if (alt.length) {
        txs = alt;
        break;
      }
    }
  }

  const nftItems = (
    Array.isArray(nftJson)
      ? nftJson
      : ((nftJson as { items?: NftItem[] } | null)?.items || [])
  ) as NftItem[];

  if (txs.length) {
    const flow = sumNativeFlow(txs);
    if (rate && rate > 0) {
      next.volumeUsd = Math.max(next.volumeUsd || 0, flow.volumeNative * rate);
      next.feesUsd = Math.max(next.feesUsd || 0, flow.feesNative * rate);
    }
    next.volumeSampleSize = txs.length;
    next.txCount = Math.max(next.txCount, txs.length);
    next.contractsDeployed = Math.max(
      next.contractsDeployed,
      txs.filter((tx) => !!tx.created_contract || !tx.to?.hash).length
    );
    next.uniqueContracts = Math.max(
      next.uniqueContracts,
      new Set(
        txs
          .map((tx) => (tx.to?.hash || tx.created_contract?.hash || "").toLowerCase())
          .filter((h) => h && h !== address.toLowerCase())
      ).size
    );
    const stamps = txs.map((t) => t.timestamp).filter(Boolean) as string[];
    if (stamps.length) {
      next.firstTx = stamps[stamps.length - 1] || next.firstTx;
      next.lastTx = stamps[0] || next.lastTx;
      if (next.firstTx) {
        next.walletAgeDays = Math.max(
          1,
          Math.round((Date.now() - new Date(next.firstTx).getTime()) / 86400000)
        );
      }
    }
  }

  if (transfers.length) {
    next.transferCount = Math.max(next.transferCount, transfers.length);
    let extraVolume = 0;
    for (const tr of transfers) {
      const decimals = Number(tr.token?.decimals || 18);
      const qty = toNumber(tr.total?.value || "0", decimals);
      const tokenRate = tr.token?.exchange_rate == null ? null : Number(tr.token.exchange_rate);
      if (tokenRate != null && Number.isFinite(tokenRate) && tokenRate > 0) {
        extraVolume += qty * tokenRate;
      }
    }
    next.volumeUsd = (next.volumeUsd || 0) + extraVolume;
    next.tokenTrades = Math.max(
      next.tokenTrades,
      transfers.filter((tr) => {
        const type = (tr.token?.type || tr.type || "").toUpperCase();
        return type.includes("ERC-20") || type === "TOKEN_TRANSFER" || !/(721|1155|NFT)/.test(type);
      }).length
    );
  }

  next.nftMints = Math.max(next.nftMints || 0, countNfts(transfers, nftItems, address));

  const talliedTxs = tallyActivity(txs.map((tx) => ({ timestamp: tx.timestamp, kind: classifyTx(tx) })));
  const talliedTransfers = tallyActivity(
    transfers.map((tr) => ({ timestamp: tr.timestamp, kind: classifyTransfer(tr) }))
  );
  mergeActivity(next, talliedTxs);
  for (const [day, kindMap] of Object.entries(talliedTransfers.kinds)) {
    if (!next.activityKinds) next.activityKinds = {};
    if (!next.activityKinds[day]) next.activityKinds[day] = {};
    for (const [kind, n] of Object.entries(kindMap)) {
      next.activityKinds[day][kind] = Math.max(next.activityKinds[day][kind] || 0, n);
    }
  }
  for (const [day, labels] of Object.entries(talliedTransfers.methods)) {
    if (!next.activityMethods) next.activityMethods = {};
    next.activityMethods[day] = [...new Set([...(next.activityMethods[day] || []), ...labels])];
  }
  applyActivity(next, [...talliedTxs.stamps, ...talliedTransfers.stamps]);

  next.interacted = next.txCount > 0 || next.transferCount > 0 || next.hasHoldings || next.imported;
  return next;
}
