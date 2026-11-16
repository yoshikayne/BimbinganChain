"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { UserRejectedRequestError } from "viem";
import { createSiweMessage } from "viem/siwe";
import { useAccount, useSignMessage } from "wagmi";
import { sepolia } from "wagmi/chains";
import { useQueryClient } from "@tanstack/react-query";
import { fetchNonce, fetchSession, logoutRequest, verifySignedMessage, type SessionInfo } from "@/lib/auth-api";

export type AuthStatus = "loading" | "signed-out" | "signing" | "signed-in";
interface AuthState {
  status: AuthStatus;
  session: SessionInfo | null;
  error: string | null;
  /** true once right after a successful login; lets the home page route to the role dashboard. */
  freshLogin: boolean;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  consumeFreshLogin: () => void;
}
const AuthContext = createContext<AuthState | null>(null);

const MESSAGE_STATEMENT = "Masuk ke BimbinganChain. Tanda tangan ini tidak mengirim transaksi dan tidak memakai gas.";
const MESSAGE_LIFETIME_MS = 5 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const { address, chainId, status: accountStatus } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [freshLogin, setFreshLogin] = useState(false);
  const everConnected = useRef(false);

  // The server cookie is the source of truth; this only mirrors it.
  useEffect(() => {
    let active = true;
    fetchSession()
      .then((value) => { if (active) { setSession(value); setStatus(value ? "signed-in" : "signed-out"); } })
      .catch(() => { if (active) { setSession(null); setStatus("signed-out"); } });
    return () => { active = false; };
  }, []);

  const signOut = useCallback(async () => {
    try { await logoutRequest(); } catch { /* cookie is cleared server-side on the next call; local state is cleared regardless */ }
    setSession(null); setStatus("signed-out"); setFreshLogin(false); setError(null);
    queryClient.removeQueries();
  }, [queryClient]);

  // Switching account or disconnecting invalidates the session (handoff 8.2).
  useEffect(() => {
    if (accountStatus === "connected") everConnected.current = true;
    if (!session) return;
    const switched = accountStatus === "connected" && address?.toLowerCase() !== session.address;
    const disconnected = accountStatus === "disconnected" && everConnected.current;
    if (switched || disconnected) void signOut();
  }, [accountStatus, address, session, signOut]);

  const signIn = useCallback(async () => {
    if (!address) { setError("Hubungkan wallet terlebih dahulu."); return false; }
    if (chainId !== sepolia.id) { setError("Pindahkan wallet ke jaringan Sepolia."); return false; }
    setStatus("signing"); setError(null);
    try {
      const nonce = await fetchNonce();
      const issuedAt = new Date();
      const message = createSiweMessage({
        address, chainId: sepolia.id, domain: window.location.host, uri: window.location.origin, version: "1",
        nonce, statement: MESSAGE_STATEMENT, issuedAt, expirationTime: new Date(issuedAt.getTime() + MESSAGE_LIFETIME_MS),
      });
      const signature = await signMessageAsync({ message });
      const verified = await verifySignedMessage(message, signature);
      if (verified.address !== address.toLowerCase()) throw new Error("Sesi tidak cocok dengan wallet aktif.");
      setSession(verified); setStatus("signed-in"); setFreshLogin(true);
      return true;
    } catch (cause) {
      setStatus("signed-out");
      const rejected = cause instanceof Error && (cause.name === "UserRejectedRequestError" || cause instanceof UserRejectedRequestError || /user rejected|denied/i.test(cause.message));
      setError(rejected ? "Tanda tangan dibatalkan di wallet." : cause instanceof Error ? cause.message : "Login gagal.");
      return false;
    }
  }, [address, chainId, signMessageAsync]);

  const value = useMemo<AuthState>(() => ({
    status, session, error, freshLogin, signIn, signOut, consumeFreshLogin: () => setFreshLogin(false),
  }), [status, session, error, freshLogin, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
