import { CHAINS, type CustomChainInput } from "@/lib/onchain";

/** Map common explorers / names → Blockscout API host (no trailing slash). */
const HOST_BY_KEY: Record<string, string> = {
  eth: "https://eth.blockscout.com",
  ethereum: "https://eth.blockscout.com",
  mainnet: "https://eth.blockscout.com",
  base: "https://base.blockscout.com",
  arb: "https://arbitrum.blockscout.com",
  arbitrum: "https://arbitrum.blockscout.com",
  op: "https://optimism.blockscout.com",
  optimism: "https://optimism.blockscout.com",
  polygon: "https://polygon.blockscout.com",
  matic: "https://polygon.blockscout.com",
  bsc: "https://bsc.blockscout.com",
  bnb: "https://bsc.blockscout.com",
  "bnb chain": "https://bsc.blockscout.com",
  kiichain: "https://blockscout.kiichain.io",
  kii: "https://blockscout.kiichain.io",
  "robinhood chain": "https://robinhoodchain.blockscout.com",
  robinhood: "https://robinhoodchain.blockscout.com",
  hyperliquid: "https://hyperliquid.blockscout.com",
};

const HOST_BY_EXPLORER: Array<[RegExp, string]> = [
  [/etherscan\.io/i, "https://eth.blockscout.com"],
  [/basescan\.org/i, "https://base.blockscout.com"],
  [/arbiscan\.io/i, "https://arbitrum.blockscout.com"],
  [/optimistic\.etherscan\.io/i, "https://optimism.blockscout.com"],
  [/polygonscan\.com/i, "https://polygon.blockscout.com"],
  [/bscscan\.com/i, "https://bsc.blockscout.com"],
  [/blockscout\.kiichain/i, "https://blockscout.kiichain.io"],
  [/robinhoodchain\.blockscout/i, "https://robinhoodchain.blockscout.com"],
];

export function resolveBlockscoutHost(input: {
  id?: string | null;
  name?: string | null;
  host?: string | null;
  explorer?: string | null;
  chainId?: number | string | null;
}): string {
  const id = String(input.id || "").toLowerCase().trim();
  const name = String(input.name || "").toLowerCase().trim();
  const chainId = String(input.chainId ?? "").trim();

  if (input.host && /blockscout/i.test(input.host)) {
    return input.host.replace(/\/$/, "");
  }

  if (HOST_BY_KEY[id]) return HOST_BY_KEY[id];
  if (HOST_BY_KEY[name]) return HOST_BY_KEY[name];

  // chainId shortcuts
  if (chainId === "1") return HOST_BY_KEY.ethereum;
  if (chainId === "8453") return HOST_BY_KEY.base;
  if (chainId === "42161") return HOST_BY_KEY.arbitrum;
  if (chainId === "10") return HOST_BY_KEY.optimism;
  if (chainId === "137") return HOST_BY_KEY.polygon;
  if (chainId === "56") return HOST_BY_KEY.bsc;
  if (chainId === "1783") return HOST_BY_KEY.kiichain;
  if (chainId === "4663") return HOST_BY_KEY.robinhood;

  const known = CHAINS.find(
    (c) =>
      c.id === id ||
      c.name.toLowerCase() === name ||
      String(c.chainId) === chainId
  );
  if (known?.host) return known.host.replace(/\/$/, "");

  const explorer = input.explorer || "";
  for (const [re, host] of HOST_BY_EXPLORER) {
    if (re.test(explorer)) return host;
  }

  const fromExplorer = explorer.replace(/\/address\/?.*$/i, "").replace(/\/$/, "");
  if (/blockscout/i.test(fromExplorer)) return fromExplorer;

  const fromHost = (input.host || "").replace(/\/$/, "");
  if (/blockscout/i.test(fromHost)) return fromHost;
  return fromHost || "";
}

export function blockscoutHostFor(
  chain: { id?: string; name?: string; explorer?: string; host?: string; chainId?: number | string } | null | undefined,
  extra?: CustomChainInput[] | null
) {
  const id = (chain?.id || "").toLowerCase();
  const name = (chain?.name || "").toLowerCase();
  const extraMatch = (extra || []).find(
    (c) => (c.id || "").toLowerCase() === id || (c.name || "").toLowerCase() === name
  );
  if (extraMatch) {
    const resolved = resolveBlockscoutHost(extraMatch);
    if (resolved) return resolved;
  }
  return resolveBlockscoutHost(chain || {});
}

/** Fill missing host / id / explorer for custom chain rows before load. */
export function hydrateCustomChain(c: CustomChainInput): CustomChainInput {
  const name = (c.name || "").trim();
  const id =
    (c.id || name || "custom")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "custom";
  const host = resolveBlockscoutHost({ ...c, id, name });
  const explorer =
    c.explorer ||
    (host ? `${host}/address/` : undefined);
  return {
    ...c,
    id: c.id || id,
    name: name || id,
    host: host || c.host,
    explorer,
    native: c.native || "ETH",
  };
}
