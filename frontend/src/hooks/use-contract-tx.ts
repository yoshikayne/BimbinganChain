"use client";
import { useCallback, useState } from "react";
import { BaseError, UserRejectedRequestError } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { sepolia } from "wagmi/chains";
import { bimbinganAbi, bimbinganDeployment } from "@/lib/contracts";

export type TxPhase = "idle" | "simulating" | "wallet" | "pending" | "success" | "error";
export interface TxState { phase: TxPhase; hash?: `0x${string}`; message?: string }

function describe(error: unknown) {
  if (error instanceof BaseError) {
    if (error.walk((item) => item instanceof UserRejectedRequestError)) return "Transaksi dibatalkan di wallet.";
    return error.shortMessage || "Transaksi gagal.";
  }
  return error instanceof Error ? error.message : "Transaksi gagal.";
}

/** simulate -> wallet -> receipt for the admin actions. Simulation catches reverts before the wallet opens. */
export function useContractTx() {
  const { address } = useAccount();
  const client = usePublicClient({ chainId: sepolia.id });
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState>({ phase: "idle" });

  const run = useCallback(async (functionName: string, args: readonly unknown[]) => {
    if (!address || !client) { setState({ phase: "error", message: "Wallet belum terhubung." }); return false; }
    setState({ phase: "simulating" });
    try {
      const { request } = await client.simulateContract({ address: bimbinganDeployment.address, abi: bimbinganAbi, functionName, args, account: address } as never);
      setState({ phase: "wallet" });
      const hash = await writeContractAsync(request as never);
      setState({ phase: "pending", hash });
      const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 1 });
      if (receipt.status !== "success") { setState({ phase: "error", hash, message: "Transaksi ditolak kontrak (reverted)." }); return false; }
      setState({ phase: "success", hash });
      return true;
    } catch (error) {
      setState((current) => ({ phase: "error", hash: current.hash, message: describe(error) }));
      return false;
    }
  }, [address, client, writeContractAsync]);

  return { state, run, reset: () => setState({ phase: "idle" }), busy: state.phase === "simulating" || state.phase === "wallet" || state.phase === "pending" };
}
