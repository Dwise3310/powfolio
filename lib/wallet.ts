const WC_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ||
  "b13c572504133be2ba2adc2011d7e95f";

type EthRequest = (args: { method: string; params?: unknown[] }) => Promise<unknown>;

type SolProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  isTrust?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  isBitKeep?: boolean;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString: () => string } }>;
};

let lastProvider: { request: EthRequest } | null = null;

function injectedProvider() {
  return (
    window as unknown as {
      ethereum?: { request: EthRequest };
    }
  ).ethereum;
}

export function isEvmAddress(value: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}

export function isSolanaAddress(value: string) {
  const v = value.trim();
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) && !v.startsWith("0x");
}

export async function connectEthereumWallet(): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("Wallet connect only works in the browser");
  }

  const eth = injectedProvider();

  if (eth) {
    const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
    const address = accounts?.[0];
    if (!address) throw new Error("Wallet connection cancelled");
    lastProvider = eth;
    return address.toLowerCase();
  }

  try {
    const { default: EthereumProvider } = await import(
      "@walletconnect/ethereum-provider"
    );

    const provider = await EthereumProvider.init({
      projectId: WC_PROJECT_ID,
      chains: [1],
      optionalChains: [1, 8453, 42161, 10],
      showQrModal: true,
      methods: ["eth_requestAccounts", "eth_accounts", "personal_sign"],
      events: ["chainChanged", "accountsChanged"],
      metadata: {
        name: "Powfolio",
        description: "Proof of work portfolio for Web3 builders",
        url: "https://www.powfolio.xyz",
        icons: ["https://www.powfolio.xyz/folio-mark.png"],
      },
    });

    await provider.enable();
    const accounts = provider.accounts;
    const address = accounts?.[0];
    if (!address) throw new Error("Wallet connection cancelled");
    lastProvider = { request: (args) => provider.request(args) as Promise<unknown> };
    return address.toLowerCase();
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes("cancelled")) {
      throw err;
    }
    throw new Error(
      err instanceof Error
        ? err.message
        : "No wallet found. Install MetaMask or scan with WalletConnect."
    );
  }
}

/** Collect common Solana injected providers (Magic Eden–style multi-wallet). */
function listSolanaProviders(): { name: string; provider: SolProvider }[] {
  if (typeof window === "undefined") return [];
  const w = window as unknown as Record<string, unknown> & {
    solana?: SolProvider;
    phantom?: { solana?: SolProvider };
    solflare?: SolProvider;
    backpack?: { solana?: SolProvider };
    trustwallet?: { solana?: SolProvider };
    coinbaseSolana?: SolProvider;
    bitkeep?: { solana?: SolProvider };
    ethereum?: { isMetaMask?: boolean; isBraveWallet?: boolean } & SolProvider;
  };
  const out: { name: string; provider: SolProvider }[] = [];
  const seen = new Set<SolProvider>();

  function add(name: string, p?: SolProvider | null) {
    if (!p?.connect || seen.has(p)) return;
    seen.add(p);
    out.push({ name, provider: p });
  }

  add("Phantom", w.phantom?.solana || (w.solana?.isPhantom ? w.solana : null));
  add("Solflare", w.solflare || (w.solana?.isSolflare ? w.solana : null));
  add("Backpack", w.backpack?.solana || (w.solana?.isBackpack ? w.solana : null));
  add("Trust", w.trustwallet?.solana || (w.solana?.isTrust ? w.solana : null));
  add("Coinbase", w.coinbaseSolana || (w.solana?.isCoinbaseWallet ? w.solana : null));
  add("Bitget", w.bitkeep?.solana || (w.solana?.isBitKeep ? w.solana : null));
  // Brave / MetaMask may expose Solana under ethereum or solana
  if (w.solana && !seen.has(w.solana)) add("Solana wallet", w.solana);
  return out;
}

/** Connect any installed Solana wallet (Phantom, Solflare, Backpack, Trust, …). */
export async function connectSolanaWallet(): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("Wallet connect only works in the browser");
  }
  const providers = listSolanaProviders();
  if (!providers.length) {
    throw new Error(
      "No Solana wallet detected. Install Phantom, Solflare, Backpack, Trust, Coinbase, Bitget, or Brave and try again."
    );
  }
  // Prefer Phantom if present, else first available
  const preferred =
    providers.find((p) => p.name === "Phantom") ||
    providers.find((p) => p.name === "Solflare") ||
    providers[0];
  const res = await preferred.provider.connect();
  const address = res?.publicKey?.toString?.();
  if (!address || !isSolanaAddress(address)) {
    throw new Error("Solana connection cancelled or invalid");
  }
  return address;
}

export async function signWalletMessage(address: string, message: string): Promise<string> {
  const provider = lastProvider || injectedProvider();
  if (!provider) {
    throw new Error("No wallet is connected. Reconnect and try again.");
  }
  const signature = await provider.request({
    method: "personal_sign",
    params: [message, address],
  });
  if (typeof signature !== "string" || !signature) {
    throw new Error("Wallet signature was cancelled");
  }
  return signature;
}
