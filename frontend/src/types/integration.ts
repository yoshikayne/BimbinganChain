export type Address = `0x${string}`;
export type Hash = `0x${string}`;
export interface Deployment { chainId: number; address: Address }
export interface ChainEntry {
  id: bigint; student: Address; reviewer: Address; status: 0 | 1 | 2;
  titleHash: Hash; notesHash: Hash; feedbackHash: Hash;
  sessionDate: bigint; createdAt: bigint; updatedAt: bigint; reviewedAt: bigint; isDeleted: boolean;
}
export interface LogbookContent {
  entryId: string; chainId: number; contractAddress: Address; hashVersion: "text-v1";
  title: string; notes: string; feedback: string | null;
  titleHash: Hash; notesHash: Hash; feedbackHash: Hash | null;
}
export interface StudentProfile {
  studentAddress: Address; name: string | null; studentNumber: string | null; thesisTitle: string | null;
}
export interface StudentPage { students: StudentProfile[]; nextCursor: string | null; syncedAt: string | null }
export interface Profile { walletAddress: Address; name: string | null; studentNumber: string | null; thesisTitle: string | null }
export interface VerifiedField { value: string | null; integrity: "verified" | "missing" | "mismatch" }
export interface ReadEntry {
  chain: ChainEntry;
  content: { title: VerifiedField; notes: VerifiedField; feedback: VerifiedField };
}
export interface ChainReader {
  snapshot: () => Promise<bigint>;
  entry: (id: bigint, block: bigint) => Promise<ChainEntry>;
  studentPage: (student: Address, offset: bigint, limit: bigint, block: bigint) => Promise<ChainEntry[]>;
  supervisorOf: (student: Address, block: bigint) => Promise<Address>;
  hasRole: (role: "STUDENT_ROLE" | "SUPERVISOR_ROLE", account: Address, block: bigint) => Promise<boolean>;
}
