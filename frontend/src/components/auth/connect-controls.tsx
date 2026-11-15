"use client";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { sepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { ROLE_LABELS, ROLE_NAMES } from "@/lib/roles";
import { useAuth } from "@/providers/auth-provider";
import { useRoles } from "@/providers/role-provider";

/** Connect / switch network / disconnect (RainbowKit) + SIWE login/logout. */
export function ConnectControls() {
  const { isConnected, chainId } = useAccount();
  const { status, error, signIn, signOut } = useAuth();
  const { roles, loading } = useRoles();
  const correctChain = isConnected && chainId === sepolia.id;
  const held = ROLE_NAMES.filter((role) => roles[role]);
  return <div className="connect-controls">
    <ConnectButton showBalance={false} accountStatus="address" chainStatus="icon" label="Hubungkan wallet" />
    {correctChain && status === "signed-out" && <Button type="button" onClick={() => void signIn()}>Masuk dengan Ethereum</Button>}
    {correctChain && status === "signing" && <Button type="button" disabled>Menunggu tanda tangan…</Button>}
    {status === "signed-in" && <>
      <span className="role-chips" aria-live="polite">{loading ? "Membaca role…" : held.length ? held.map((role) => <span key={role} className="role-chip">{ROLE_LABELS[role]}</span>) : <span className="role-chip role-chip-none">Belum ada role</span>}</span>
      <Button type="button" className="button-secondary" onClick={() => void signOut()}>Keluar</Button>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
