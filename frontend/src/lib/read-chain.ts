import { createPublicClient, http, type Abi } from "viem";
import { sepolia } from "viem/chains";
import { ReadError } from "./read-errors.ts";
import type { Address, ChainEntry, ChainReader, Deployment } from "../types/integration.ts";

export function createReadPublicClient(rpcUrl: string, deployment: Deployment) {
  let url: URL;
  try { url = new URL(rpcUrl); } catch { throw new ReadError("RPC_MISSING", "RPC Sepolia belum dikonfigurasi."); }
  if (!(url.protocol === "https:" || url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) || url.username || url.password) throw new ReadError("RPC_INVALID", "Gunakan RPC HTTPS atau localhost tanpa kredensial di URL.");
  if (deployment.chainId !== sepolia.id) throw new ReadError("WRONG_CHAIN", "Konfigurasi aplikasi harus memakai Sepolia.");
  return createPublicClient({ chain: sepolia, transport: http(rpcUrl, { timeout: 15_000, retryCount: 1 }) });
}
export function createChainReader(rpcUrl: string, deployment: Deployment, abi: Abi): ChainReader {
  const client = createReadPublicClient(rpcUrl, deployment);
  async function read(functionName: string, args: readonly unknown[], blockNumber: bigint) {
    return client.readContract({ address: deployment.address, abi, functionName, args, blockNumber });
  }
  return {
    async snapshot() {
      if (await client.getChainId() !== deployment.chainId) throw new ReadError("WRONG_CHAIN", "RPC tidak menunjuk ke jaringan Sepolia.");
      const block = await client.getBlockNumber({ cacheTime: 0 });
      const code = await client.getCode({ address: deployment.address, blockNumber: block });
      if (!code || code === "0x") throw new ReadError("NO_CONTRACT", "Kontrak tidak ditemukan pada jaringan yang dipilih.");
      return block;
    },
    async entry(id, block) { return await read("getEntry", [id], block) as ChainEntry; },
    async studentPage(student, offset, limit, block) { return await read("getStudentEntries", [student, offset, limit], block) as ChainEntry[]; },
    async supervisorOf(student, block) { return await read("supervisorOf", [student], block) as Address; },
    async hasRole(role, account, block) {
      const roleHash = await read(role, [], block);
      return await read("hasRole", [roleHash, account], block) as boolean;
    },
  };
}
