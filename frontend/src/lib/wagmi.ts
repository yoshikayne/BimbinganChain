import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import { injectedWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { sepolia } from "wagmi/chains";

// Single wallet connection for the whole app (part 4). Sepolia only.
// Everything here is public: the WalletConnect project id and RPC URL are visible in the browser.
// The wallet list is explicit (no Coinbase/Base) so the build does not pull optional x402 packages.
const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "bimbinganchain-local-placeholder";
if (typeof window !== "undefined" && !process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID) {
  console.warn("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID belum diisi: hanya wallet browser (MetaMask) yang akan bekerja.");
}

const connectors = connectorsForWallets(
  [{ groupName: "Wallet", wallets: [metaMaskWallet, rainbowWallet, walletConnectWallet, injectedWallet] }],
  { appName: "BimbinganChain", projectId },
);

export const wagmiConfig = createConfig({
  connectors,
  chains: [sepolia],
  transports: { [sepolia.id]: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined) },
  ssr: true,
});
