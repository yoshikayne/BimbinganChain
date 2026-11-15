"use client";
import type { ReactNode } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { sepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ROLE_LABELS, type RoleName } from "@/lib/roles";
import { useAuth } from "@/providers/auth-provider";
import { useRoles } from "@/providers/role-provider";

/**
 * UI guard for role pages. It only decides what to render: the contract and the API
 * enforce every action on their own, so removing this guard grants nothing.
 */
export function RoleGate({ allow, children }: { allow: RoleName[]; children: ReactNode }) {
  const { isConnected, chainId } = useAccount();
  const { status, signIn, error } = useAuth();
  const { roles, loading, error: roleError, ready } = useRoles();
  const names = allow.map((role) => ROLE_LABELS[role]).join(" / ");

  if (!isConnected) return <div className="detail-panel gate"><EmptyState title="Hubungkan wallet" description={`Halaman ${names} memerlukan wallet yang terhubung ke Sepolia.`} /><ConnectButton label="Hubungkan wallet" /></div>;
  if (chainId !== sepolia.id) return <div className="detail-panel gate"><EmptyState title="Jaringan belum sesuai" description="Pindahkan wallet ke jaringan Sepolia melalui tombol jaringan di atas." /></div>;
  if (status === "loading") return <EmptyState title="Memeriksa sesi…" description="Mohon tunggu sebentar." />;
  if (status !== "signed-in") return <div className="detail-panel gate"><EmptyState title="Masuk terlebih dahulu" description="Tanda tangani pesan SIWE untuk membuktikan kepemilikan wallet. Tidak ada transaksi dan tidak memakai gas." /><Button type="button" onClick={() => void signIn()} disabled={status === "signing"}>{status === "signing" ? "Menunggu tanda tangan…" : "Masuk dengan Ethereum"}</Button>{error && <p className="form-error" role="alert">{error}</p>}</div>;
  if (loading) return <EmptyState title="Membaca role…" description="Mengambil role wallet dari kontrak." />;
  if (roleError) return <EmptyState title="Role tidak dapat dibaca" description="Periksa RPC Sepolia lalu muat ulang halaman." />;
  if (!ready || !allow.some((role) => roles[role])) return <EmptyState title="Akses ditolak" description={`Wallet ini tidak memiliki role ${names} pada kontrak. Minta admin memberikan role melalui panel Admin.`} />;
  return <>{children}</>;
}
