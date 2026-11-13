import { zeroHash } from "viem";
import { syncAssignments } from "./assignment-index.ts";
import { ApiError, badRequest, forbidden, notFound, parseAddress } from "./http.ts";
import type { ApiContext } from "./context.ts";
import type { Session } from "./session.ts";
import type { Address, LogbookContent, Profile, StudentPage, StudentProfile } from "../types/integration.ts";

interface ProfileRow { wallet_address: string; name: string | null; student_number: string | null; thesis_title: string | null }

async function loadProfile(context: ApiContext, wallet: Address): Promise<ProfileRow | null> {
  const rows = await context.db.query<ProfileRow>("select wallet_address, name, student_number, thesis_title from profiles where wallet_address = $1", [wallet]);
  return rows[0] ?? null;
}
const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function isAssignedSupervisor(context: ApiContext, supervisor: Address, student: Address) {
  // Live on-chain check: the index is never used for authorization.
  const [role, assigned] = await Promise.all([context.chain.hasRole("SUPERVISOR_ROLE", supervisor), context.chain.supervisorOf(student)]);
  return role && sameAddress(assigned, supervisor);
}

/** GET /api/me — identity comes from the session, never from the browser. */
export async function getMe(context: ApiContext, session: Session): Promise<Profile> {
  const profile = await loadProfile(context, session.address);
  return { walletAddress: session.address, name: profile?.name ?? null, studentNumber: profile?.student_number ?? null, thesisTitle: profile?.thesis_title ?? null };
}

/** GET /api/students/:address — the student themself, or their current assigned supervisor. */
export async function getStudent(context: ApiContext, session: Session, rawAddress: string): Promise<StudentProfile> {
  const student = parseAddress(rawAddress);
  if (!sameAddress(student, session.address) && !await isAssignedSupervisor(context, session.address, student)) throw forbidden();
  const profile = await loadProfile(context, student);
  // Echo the requested address exactly; the frontend rejects a different one.
  return { studentAddress: rawAddress as Address, name: profile?.name ?? null, studentNumber: profile?.student_number ?? null, thesisTitle: profile?.thesis_title ?? null };
}

function decodeCursor(value: string | null): Address | null {
  if (value === null) return null;
  if (value.length === 0 || value.length > 500) throw badRequest("Cursor tidak valid.", "INVALID_CURSOR");
  let decoded: unknown;
  try { decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")); } catch { throw badRequest("Cursor tidak valid.", "INVALID_CURSOR"); }
  if (!decoded || typeof decoded !== "object" || typeof (decoded as { a?: unknown }).a !== "string") throw badRequest("Cursor tidak valid.", "INVALID_CURSOR");
  return parseAddress((decoded as { a: string }).a);
}
const encodeCursor = (student: string) => Buffer.from(JSON.stringify({ a: student })).toString("base64url");

export const STUDENT_PAGE_SIZE = 100;

/** GET /api/supervisor/students — supervisor identity from the session; assignment from the index. */
export async function listSupervisorStudents(context: ApiContext, session: Session, cursor: string | null): Promise<StudentPage> {
  const after = decodeCursor(cursor);
  if (!await context.chain.hasRole("SUPERVISOR_ROLE", session.address)) throw forbidden("Wallet tidak memiliki SUPERVISOR_ROLE.");
  let syncedAt: Date | null = null;
  try { syncedAt = await syncAssignments(context); }
  catch (error) {
    // Serve the last good index if the RPC is temporarily down; fail only if there is none.
    const rows = await context.db.query<{ synced_at: Date | string | null }>(
      "select synced_at from chain_sync_state where chain_id = $1 and contract_address = $2 and stream = 'assignments'",
      [context.deployment.chainId, context.deployment.address.toLowerCase()]);
    if (!rows[0]?.synced_at) throw error instanceof ApiError ? error : new ApiError(503, "INDEX_UNAVAILABLE", "Indeks assignment belum dapat dibuat. Coba lagi nanti.");
    console.error("[api] assignment sync failed, serving last index", error);
    syncedAt = new Date(rows[0].synced_at);
  }
  const rows = await context.db.query<ProfileRow & { student_address: string }>(
    `select a.student_address, p.name, p.student_number, p.thesis_title
       from supervisor_assignments a
       join student_roles r on r.chain_id = a.chain_id and r.contract_address = a.contract_address and r.account_address = a.student_address and r.has_role
       left join profiles p on p.wallet_address = a.student_address
      where a.chain_id = $1 and a.contract_address = $2 and a.supervisor_address = $3 and ($4::text is null or a.student_address > $4)
      order by a.student_address
      limit $5`,
    [context.deployment.chainId, context.deployment.address.toLowerCase(), session.address, after, STUDENT_PAGE_SIZE + 1]);
  const page = rows.slice(0, STUDENT_PAGE_SIZE);
  return {
    students: page.map((row) => ({ studentAddress: row.student_address as Address, name: row.name, studentNumber: row.student_number, thesisTitle: row.thesis_title })),
    nextCursor: rows.length > STUDENT_PAGE_SIZE ? encodeCursor(page[page.length - 1]!.student_address) : null,
    syncedAt: syncedAt ? syncedAt.toISOString() : null,
  };
}

/**
 * GET /api/logbooks/:entryId — the text versions whose hashes match the CURRENT
 * on-chain state (not the newest draft). Status is never taken from here.
 */
export async function getLogbookContent(context: ApiContext, session: Session, entryId: string, query: URLSearchParams): Promise<LogbookContent> {
  const chainId = query.get("chainId");
  const contract = query.get("contract");
  if (chainId !== String(context.deployment.chainId) || !contract || !sameAddress(contract, context.deployment.address)) throw badRequest("chainId atau contract tidak sesuai deployment.", "WRONG_DEPLOYMENT");
  const entry = await context.chain.getEntry(BigInt(entryId));
  if (!entry) throw notFound("Logbook tidak ditemukan di kontrak.");
  if (!sameAddress(entry.student, session.address) && !await isAssignedSupervisor(context, session.address, entry.student)) throw forbidden();

  const key = [context.deployment.chainId, context.deployment.address.toLowerCase(), entryId];
  const [logbook] = await context.db.query<{ title: string; title_hash: string }>(
    "select title, title_hash from logbooks where chain_id = $1 and contract_address = $2 and entry_id = $3", key);
  const [note] = await context.db.query<{ notes: string; notes_hash: string }>(
    "select notes, notes_hash from logbook_note_versions where chain_id = $1 and contract_address = $2 and entry_id = $3 and notes_hash = $4 order by id desc limit 1",
    [...key, entry.notesHash.toLowerCase()]);
  if (!logbook || logbook.title_hash !== entry.titleHash.toLowerCase() || !note) throw notFound("Teks off-chain belum tersedia untuk versi on-chain ini.");

  let feedback: string | null = null;
  let feedbackHash: `0x${string}` | null = null;
  if (entry.feedbackHash.toLowerCase() !== zeroHash) {
    const [review] = await context.db.query<{ feedback: string | null; feedback_hash: string }>(
      "select feedback, feedback_hash from logbook_reviews where chain_id = $1 and contract_address = $2 and entry_id = $3 and feedback_hash = $4 and feedback is not null order by id desc limit 1",
      [...key, entry.feedbackHash.toLowerCase()]);
    // Missing feedback text stays null/null; the frontend shows it as "missing".
    if (review?.feedback) { feedback = review.feedback; feedbackHash = review.feedback_hash as `0x${string}`; }
  }
  return {
    entryId, chainId: context.deployment.chainId, contractAddress: context.deployment.address, hashVersion: "text-v1",
    title: logbook.title, notes: note.notes, feedback,
    titleHash: logbook.title_hash as `0x${string}`, notesHash: note.notes_hash as `0x${string}`, feedbackHash,
  };
}
