import type { Abi } from "viem";
import { createServerChain, type ServerChain } from "./chain.ts";
import { createPostgresDb, type Db } from "./db.ts";
import { ApiError } from "./http.ts";
import { requireSession, type Session } from "./session.ts";
import type { Deployment } from "../types/integration.ts";

/** Everything a part 5 route needs. Built from env in the app, injected in tests. */
export interface ApiContext {
  db: Db;
  chain: ServerChain;
  deployment: Deployment;
  abi: Abi;
  sessionSecret: string;
  /** Exact origin allowed to send writes, e.g. https://bimbinganchain.vercel.app. */
  appOrigin: string | null;
  /** Block the contract was deployed in; start of the assignment index. */
  deployBlock: bigint | null;
  /** Max block span per eth_getLogs call (public RPCs limit this). */
  logBlockRange: bigint;
  /** Confirmations required before a receipt or log is treated as synced. */
  confirmations: number;
  draftTtlSeconds: number;
  now: () => Date;
}

let override: ApiContext | null = null;
let cached: Promise<ApiContext> | null = null;

/** Tests only. */
export function setApiContextForTests(context: ApiContext | null) { override = context; cached = null; }

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server environment variable ${name}`);
  return value;
}

async function fromEnvironment(): Promise<ApiContext> {
  if (typeof window !== "undefined") throw new Error("Server context must not run in the browser");
  // Canonical ABI/address (handoff §4): never keep a second manual copy.
  const { bimbinganAbi, bimbinganDeployment } = await import("../lib/contracts.ts");
  const production = process.env.NODE_ENV === "production";
  const appOrigin = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : null;
  if (production && !appOrigin) throw new Error("APP_ORIGIN is required in production");
  const rpc = process.env.SEPOLIA_RPC_URL || requiredEnv("NEXT_PUBLIC_SEPOLIA_RPC_URL");
  const deployBlock = process.env.CONTRACT_DEPLOY_BLOCK;
  if (deployBlock !== undefined && deployBlock !== "" && !/^\d+$/.test(deployBlock)) throw new Error("CONTRACT_DEPLOY_BLOCK must be a block number");
  return {
    db: await createPostgresDb(requiredEnv("DATABASE_URL")),
    chain: createServerChain(rpc, bimbinganDeployment, bimbinganAbi),
    deployment: bimbinganDeployment,
    abi: bimbinganAbi,
    sessionSecret: requiredEnv("SIWE_SESSION_SECRET"),
    appOrigin,
    deployBlock: deployBlock ? BigInt(deployBlock) : null,
    logBlockRange: BigInt(process.env.LOG_BLOCK_RANGE || "5000"),
    confirmations: 2,
    draftTtlSeconds: 24 * 60 * 60,
    now: () => new Date(),
  };
}

export async function apiContext(): Promise<ApiContext> {
  if (override) return override;
  cached ??= fromEnvironment().catch((error) => {
    cached = null;
    console.error("[api] backend configuration error", error instanceof Error ? error.message : error);
    throw new ApiError(503, "BACKEND_NOT_CONFIGURED", "Backend belum dikonfigurasi di server.");
  });
  return cached;
}

export function sessionFor(context: ApiContext, request: Request): Promise<Session> {
  return requireSession(request, { db: context.db, sessionSecret: context.sessionSecret, chainId: context.deployment.chainId, now: context.now });
}
