import type { Address, Deployment, Hash } from "./integration";
import type { LogbookInput } from "../lib/logbook-rules";

export type WriteIntent = ({ operation: "create" } & LogbookInput)
  | ({ operation: "update"; entryId: string } & LogbookInput)
  | { operation: "delete"; entryId: string }
  | { operation: "review"; entryId: string; approve: boolean; feedback: string; expectedNotesHash: Hash };
export interface ContractCall {
  functionName: "createEntry" | "updateEntry" | "deleteEntry" | "reviewEntry";
  args: (string | boolean)[];
}
export interface PreparedWrite {
  operation: WriteIntent["operation"]; entryId: string | null; call: ContractCall;
  title?: string; notes?: string; feedback?: string | null; hashVersion: "text-v1";
  titleHash?: Hash; notesHash?: Hash; feedbackHash?: Hash; sessionDate?: string; expectedNotesHash?: Hash;
}
export interface PendingWrite extends Deployment {
  version: 1; account: Address; draftId: string; operation: WriteIntent["operation"];
  call: ContractCall; txHash: Hash | null; entryId: string | null;
}
export type WritePhase = "idle" | "preparing" | "simulating" | "awaiting-wallet" | "confirming" | "syncing" | "success" | "error" | "recovery-blocked" | "confirmation-unknown" | "sync-pending";
export interface WriteState { phase: WritePhase; message: string | null; pending: PendingWrite | null }
export interface WriteGateway {
  preflight: (plan: PreparedWrite) => Promise<void>;
  simulate: (call: ContractCall) => Promise<void>;
  send: (call: ContractCall) => Promise<Hash>;
  confirm: (pending: PendingWrite) => Promise<{ txHash: Hash; entryId: string }>;
}
export interface DraftApi {
  prepare: (plan: PreparedWrite) => Promise<string>;
  associate: (pending: PendingWrite) => Promise<"pending" | "synced">;
}
export interface TransactionJournal {
  load: () => PendingWrite | null;
  save: (pending: PendingWrite) => void;
  clear: () => void;
}
