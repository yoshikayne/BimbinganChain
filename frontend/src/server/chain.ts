import { BaseError, ContractFunctionRevertedError, getAbiItem, type Abi, type AbiEvent, type Transaction, type TransactionReceipt } from "viem";
import { createReadPublicClient } from "../lib/read-chain.ts";
import type { Address, ChainEntry, Deployment, Hash } from "../types/integration.ts";

/**
 * Server-side, read-only view of the BimbinganChain contract.
 * The backend never holds a private key and never sends transactions.
 * Roles, assignment, ownership and status are always taken from here.
 */
export type RoleName = "STUDENT_ROLE" | "SUPERVISOR_ROLE";

export interface ContractLog {
  eventName: "SupervisorAssigned" | "RoleGranted" | "RoleRevoked";
  args: Record<string, unknown>;
  blockNumber: bigint;
  logIndex: number;
  transactionHash: Hash;
}

export interface ServerChain {
  chainId(): Promise<number>;
  blockNumber(): Promise<bigint>;
  hasCode(block: bigint): Promise<boolean>;
  hasRole(role: RoleName, account: Address): Promise<boolean>;
  roleId(role: RoleName): Promise<Hash>;
  supervisorOf(student: Address): Promise<Address>;
  /** null when the contract reverts with EntryNotFound. */
  getEntry(id: bigint, blockNumber?: bigint): Promise<ChainEntry | null>;
  getTransaction(hash: Hash): Promise<Pick<Transaction, "from" | "to" | "value" | "input"> | null>;
  getReceipt(hash: Hash): Promise<Pick<TransactionReceipt, "status" | "transactionHash" | "logs" | "blockNumber"> | null>;
  getIndexLogs(fromBlock: bigint, toBlock: bigint): Promise<ContractLog[]>;
}

function isRevert(error: unknown, name: string) {
  if (!(error instanceof BaseError)) return false;
  const revert = error.walk((item) => item instanceof ContractFunctionRevertedError);
  return revert instanceof ContractFunctionRevertedError && revert.data?.errorName === name;
}
function isNotFound(error: unknown) {
  return error instanceof BaseError && /TransactionNotFound|TransactionReceiptNotFound/.test(error.name);
}

export function createServerChain(rpcUrl: string, deployment: Deployment, abi: Abi): ServerChain {
  const client = createReadPublicClient(rpcUrl, deployment);
  const target = { address: deployment.address, abi } as const;
  const roleCache = new Map<RoleName, Hash>();
  const events = (["SupervisorAssigned", "RoleGranted", "RoleRevoked"] as const).map((name) => getAbiItem({ abi, name }) as AbiEvent);
  async function roleId(role: RoleName) {
    const cached = roleCache.get(role);
    if (cached) return cached;
    const id = await client.readContract({ ...target, functionName: role, args: [] }) as Hash;
    roleCache.set(role, id);
    return id;
  }
  return {
    chainId: () => client.getChainId(),
    blockNumber: () => client.getBlockNumber({ cacheTime: 0 }),
    async hasCode(block) {
      const code = await client.getCode({ address: deployment.address, blockNumber: block });
      return !!code && code !== "0x";
    },
    roleId,
    async hasRole(role, account) {
      return await client.readContract({ ...target, functionName: "hasRole", args: [await roleId(role), account] }) as boolean;
    },
    async supervisorOf(student) {
      return await client.readContract({ ...target, functionName: "supervisorOf", args: [student] }) as Address;
    },
    async getEntry(id, blockNumber) {
      try { return await client.readContract({ ...target, functionName: "getEntry", args: [id], ...(blockNumber !== undefined ? { blockNumber } : {}) }) as ChainEntry; }
      catch (error) { if (isRevert(error, "EntryNotFound")) return null; throw error; }
    },
    async getTransaction(hash) {
      try { return await client.getTransaction({ hash }); } catch (error) { if (isNotFound(error)) return null; throw error; }
    },
    async getReceipt(hash) {
      try { return await client.getTransactionReceipt({ hash }); } catch (error) { if (isNotFound(error)) return null; throw error; }
    },
    async getIndexLogs(fromBlock, toBlock) {
      const logs = await client.getLogs({ address: deployment.address, events, fromBlock, toBlock, strict: true });
      return logs.map((log) => ({
        eventName: log.eventName as ContractLog["eventName"], args: log.args as Record<string, unknown>,
        blockNumber: log.blockNumber, logIndex: log.logIndex, transactionHash: log.transactionHash,
      }));
    },
  };
}
