import { ApiError } from "./http.ts";
import type { ApiContext } from "./context.ts";
import type { Queryable } from "./db.ts";

/**
 * The contract has no "students of supervisor X" getter, so the backend indexes
 * SupervisorAssigned (latest per student wins, which covers reassignment) and
 * RoleGranted/RoleRevoked for STUDENT_ROLE (revoked students drop out).
 * Only blocks with the required confirmations are indexed. The position is
 * stored per (chain, contract) so indexing resumes where it stopped.
 */
const STREAM = "assignments";
const MIN_RESYNC_MS = 10_000;
const MAX_CHUNKS_PER_CALL = 20;

interface SyncRow { deploy_block: string; next_block: string; synced_at: Date | string | null }

async function findDeployBlock(context: ApiContext): Promise<bigint> {
  if (context.deployBlock !== null) return context.deployBlock;
  // Fallback: binary search the first block with contract code (needs historical state on the RPC).
  let high = await context.chain.blockNumber();
  if (!await context.chain.hasCode(high)) throw new ApiError(503, "NO_CONTRACT", "Kontrak tidak ditemukan pada RPC yang dipakai server.");
  let low = 0n;
  while (low < high) {
    const mid = (low + high) / 2n;
    if (await context.chain.hasCode(mid)) high = mid; else low = mid + 1n;
  }
  return low;
}

async function loadState(context: ApiContext): Promise<SyncRow | null> {
  const rows = await context.db.query<SyncRow>(
    "select deploy_block::text, next_block::text, synced_at from chain_sync_state where chain_id = $1 and contract_address = $2 and stream = $3",
    [context.deployment.chainId, context.deployment.address.toLowerCase(), STREAM]);
  return rows[0] ?? null;
}

const lower = (value: unknown) => String(value).toLowerCase();

export async function syncAssignments(context: ApiContext, options: { force?: boolean } = {}): Promise<Date | null> {
  const chainId = context.deployment.chainId;
  const contract = context.deployment.address.toLowerCase();
  let state = await loadState(context);
  if (!state) {
    let deployBlock: bigint;
    try { deployBlock = await findDeployBlock(context); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "INDEX_NOT_CONFIGURED", "Isi CONTRACT_DEPLOY_BLOCK agar daftar mahasiswa dapat diindeks.");
    }
    await context.db.query(
      "insert into chain_sync_state (chain_id, contract_address, stream, deploy_block, next_block) values ($1, $2, $3, $4, $4) on conflict do nothing",
      [chainId, contract, STREAM, deployBlock.toString()]);
    state = (await loadState(context))!;
  }
  const lastSync = state.synced_at ? new Date(state.synced_at) : null;
  if (!options.force && lastSync && context.now().getTime() - lastSync.getTime() < MIN_RESYNC_MS) return lastSync;

  const studentRole = (await context.chain.roleId("STUDENT_ROLE")).toLowerCase();
  const latest = await context.chain.blockNumber();
  const safe = latest - BigInt(context.confirmations - 1);
  let next = BigInt(state.next_block);
  for (let chunk = 0; chunk < MAX_CHUNKS_PER_CALL && next <= safe; chunk++) {
    const to = next + context.logBlockRange - 1n < safe ? next + context.logBlockRange - 1n : safe;
    const logs = await context.chain.getIndexLogs(next, to);
    logs.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));
    const from = next;
    await context.db.transaction(async (tx) => {
      // Lock the position row so concurrent requests cannot apply the same range twice.
      const [row] = await tx.query<{ next_block: string }>(
        "select next_block::text from chain_sync_state where chain_id = $1 and contract_address = $2 and stream = $3 for update", [chainId, contract, STREAM]);
      if (!row || BigInt(row.next_block) !== from) return;
      for (const log of logs) await applyLog(tx, chainId, contract, studentRole, log);
      const caughtUp = to >= safe;
      await tx.query(
        `update chain_sync_state set next_block = $4${caughtUp ? ", synced_at = $5" : ""} where chain_id = $1 and contract_address = $2 and stream = $3`,
        caughtUp ? [chainId, contract, STREAM, (to + 1n).toString(), context.now()] : [chainId, contract, STREAM, (to + 1n).toString()]);
    });
    next = to + 1n;
  }
  if (next > safe && (state.next_block === next.toString())) {
    // Nothing new to index; still record that the index is current.
    await context.db.query("update chain_sync_state set synced_at = $4 where chain_id = $1 and contract_address = $2 and stream = $3", [chainId, contract, STREAM, context.now()]);
  }
  const after = await loadState(context);
  return after?.synced_at ? new Date(after.synced_at) : null;
}

async function applyLog(tx: Queryable, chainId: number, contract: string, studentRole: string, log: Awaited<ReturnType<ApiContext["chain"]["getIndexLogs"]>>[number]) {
  const position = [log.blockNumber.toString(), log.logIndex];
  if (log.eventName === "SupervisorAssigned") {
    await tx.query(
      `insert into supervisor_assignments (chain_id, contract_address, student_address, supervisor_address, block_number, log_index, tx_hash)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (chain_id, contract_address, student_address) do update
         set supervisor_address = excluded.supervisor_address, block_number = excluded.block_number, log_index = excluded.log_index, tx_hash = excluded.tx_hash
         where (supervisor_assignments.block_number, supervisor_assignments.log_index) < (excluded.block_number, excluded.log_index)`,
      [chainId, contract, lower(log.args.student), lower(log.args.supervisor), ...position, log.transactionHash.toLowerCase()]);
    return;
  }
  if (lower(log.args.role) !== studentRole) return;
  await tx.query(
    `insert into student_roles (chain_id, contract_address, account_address, has_role, block_number, log_index)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (chain_id, contract_address, account_address) do update
       set has_role = excluded.has_role, block_number = excluded.block_number, log_index = excluded.log_index
       where (student_roles.block_number, student_roles.log_index) < (excluded.block_number, excluded.log_index)`,
    [chainId, contract, lower(log.args.account), log.eventName === "RoleGranted", ...position]);
}
