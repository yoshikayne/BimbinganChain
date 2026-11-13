import { zeroHash } from "viem";
import { hashText } from "../lib/content-integrity.ts";
import { canDelete, canEdit, jakartaToday, normalizeText, validateFeedback, validateLogbook } from "../lib/logbook-rules.ts";
import { ReadError } from "../lib/read-errors.ts";
import { verifyWriteReceipt } from "../lib/write-gateway.ts";
import { isUniqueViolation } from "./db.ts";
import { ApiError, badRequest, conflict, forbidden, notFound, parseAddress, parseEntryId, parseHash, unprocessable } from "./http.ts";
import type { ApiContext } from "./context.ts";
import type { Queryable } from "./db.ts";
import type { Session } from "./session.ts";
import type { Address, ChainEntry, Hash } from "../types/integration.ts";
import type { ContractCall, PendingWrite } from "../types/transactions.ts";

type Operation = "create" | "update" | "delete" | "review";
type ContentPayload = { title: string; notes: string; titleHash: Hash; notesHash: Hash; sessionDate: string };
type ReviewPayload = { approve: boolean; feedback: string | null; feedbackHash: Hash; expectedNotesHash: Hash };
type DraftPayload = ContentPayload | ReviewPayload | Record<string, never>;

interface DraftRow {
  id: string; owner_address: string; operation: Operation; chain_id: number; contract_address: string; entry_id: string | null;
  payload: DraftPayload | string; status: "open" | "submitted" | "synced" | "failed"; tx_hash: string | null;
  failure_code: string | null; synced_entry_id: string | null; expires_at: Date | string;
}

const STATUS = ["Pending", "Approved", "Rejected"] as const;
const MAX_OPEN_DRAFTS_PER_HOUR = 60;

const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const view = (entry: ChainEntry) => ({ status: STATUS[entry.status], isDeleted: entry.isDeleted });

function randomDraftId() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
}

function text(body: Record<string, unknown>, key: string) {
  const value = body[key];
  if (typeof value !== "string") throw badRequest(`Field ${key} wajib berupa teks.`);
  return value;
}

/** Same date rule as the frontend: 00.00 WIB, after 1970-01-01, not after today (WIB). */
function parseSessionDate(value: unknown, now: Date): { seconds: string; date: string } {
  if (typeof value !== "string" || !/^[1-9]\d{0,19}$/.test(value) || BigInt(value) >= 2n ** 64n) throw badRequest("sessionDate harus string timestamp detik.", "INVALID_SESSION_DATE");
  const seconds = Number(value);
  if (!Number.isSafeInteger(seconds) || (seconds + 7 * 3600) % 86_400 !== 0) throw unprocessable("sessionDate harus pukul 00.00 WIB.", "INVALID_SESSION_DATE");
  const date = new Date((seconds + 7 * 3600) * 1000).toISOString().slice(0, 10);
  return { seconds: value, date };
}

function validateContent(body: Record<string, unknown>, now: Date): ContentPayload {
  const rawTitle = text(body, "title"), rawNotes = text(body, "notes");
  const { seconds, date } = parseSessionDate(body.sessionDate, now);
  const errors = validateLogbook({ title: rawTitle, notes: rawNotes, sessionDate: date }, jakartaToday(now));
  const first = Object.values(errors)[0];
  if (first) throw unprocessable(first);
  const title = normalizeText(rawTitle), notes = normalizeText(rawNotes);
  // The server always recomputes; a browser-supplied hash proves nothing.
  const titleHash = hashText(title), notesHash = hashText(notes);
  if (parseHash(body.titleHash, "titleHash") !== titleHash || parseHash(body.notesHash, "notesHash") !== notesHash) throw unprocessable("Hash dari browser tidak sesuai teks (text-v1).", "HASH_MISMATCH");
  return { title, notes, titleHash, notesHash, sessionDate: seconds };
}

function buildCall(operation: Operation, entryId: string | null, payload: DraftPayload): ContractCall {
  if (operation === "create") { const p = payload as ContentPayload; return { functionName: "createEntry", args: [p.titleHash, p.notesHash, p.sessionDate] }; }
  if (operation === "update") { const p = payload as ContentPayload; return { functionName: "updateEntry", args: [entryId!, p.notesHash, p.sessionDate] }; }
  if (operation === "delete") return { functionName: "deleteEntry", args: [entryId!] };
  const p = payload as ReviewPayload;
  return { functionName: "reviewEntry", args: [entryId!, p.approve, p.feedbackHash] };
}

async function loadEntry(context: ApiContext, entryId: string) {
  const entry = await context.chain.getEntry(BigInt(entryId));
  if (!entry) throw notFound("Logbook tidak ditemukan di kontrak.");
  return entry;
}

/** POST /api/logbook-drafts */
export async function createDraft(context: ApiContext, session: Session, body: Record<string, unknown>) {
  const operation = body.operation;
  if (operation !== "create" && operation !== "update" && operation !== "delete" && operation !== "review") throw badRequest("Operasi tidak dikenal.", "INVALID_OPERATION");
  if (body.hashVersion !== "text-v1") throw badRequest("hashVersion harus text-v1.", "UNSUPPORTED_HASH_VERSION");
  if (body.chainId !== context.deployment.chainId || typeof body.contractAddress !== "string" || !sameAddress(body.contractAddress, context.deployment.address)) throw badRequest("chainId atau contractAddress tidak sesuai deployment.", "WRONG_DEPLOYMENT");
  const entryId = operation === "create" ? (body.entryId === null ? null : (() => { throw badRequest("entryId harus null untuk create."); })()) : parseEntryId(body.entryId);
  const now = context.now();
  const me = session.address;

  let payload: DraftPayload;
  if (operation === "create") {
    if (!await context.chain.hasRole("STUDENT_ROLE", me)) throw forbidden("Wallet tidak memiliki STUDENT_ROLE.");
    payload = validateContent(body, now);
  } else if (operation === "update" || operation === "delete") {
    const [entry, role] = await Promise.all([loadEntry(context, entryId!), context.chain.hasRole("STUDENT_ROLE", me)]);
    if (!role || !sameAddress(entry.student, me)) throw forbidden("Logbook bukan milik wallet ini.");
    if (operation === "delete") {
      if (!canDelete(view(entry))) throw conflict("Hanya logbook Pending aktif yang dapat dihapus.", "ENTRY_LOCKED");
      payload = {};
    } else {
      if (!canEdit(view(entry))) throw conflict("Logbook tidak dapat diedit pada status sekarang.", "ENTRY_LOCKED");
      payload = validateContent(body, now);
      if (payload.titleHash !== entry.titleHash.toLowerCase()) throw conflict("Judul tidak sesuai hash on-chain; judul tidak dapat diubah.", "TITLE_MISMATCH");
    }
  } else {
    const [entry, role] = await Promise.all([loadEntry(context, entryId!), context.chain.hasRole("SUPERVISOR_ROLE", me)]);
    if (!role || !sameAddress(await context.chain.supervisorOf(entry.student), me)) throw forbidden("Wallet ini bukan dosen yang ditugaskan.");
    if (entry.isDeleted || entry.status !== 0) throw conflict("Hanya logbook Pending aktif yang dapat direview.", "ENTRY_NOT_PENDING");
    if (typeof body.approve !== "boolean") throw badRequest("approve wajib boolean.");
    if (body.feedback !== null && typeof body.feedback !== "string") throw badRequest("feedback harus teks atau null.");
    const error = validateFeedback(body.feedback ?? "", body.approve);
    if (error) throw unprocessable(error, "INVALID_FEEDBACK");
    const feedback = normalizeText(body.feedback ?? "") || null;
    const feedbackHash = feedback ? hashText(feedback) : zeroHash;
    if (parseHash(body.feedbackHash, "feedbackHash") !== feedbackHash) throw unprocessable("feedbackHash tidak sesuai teks feedback (text-v1).", "HASH_MISMATCH");
    const expectedNotesHash = parseHash(body.expectedNotesHash, "expectedNotesHash");
    if (expectedNotesHash !== entry.notesHash.toLowerCase()) throw conflict("Catatan mahasiswa berubah sejak dibuka. Muat ulang sebelum review.", "STALE_REVIEW");
    payload = { approve: body.approve, feedback, feedbackHash, expectedNotesHash };
  }

  const [{ count }] = await context.db.query<{ count: string | number }>(
    "select count(*)::int as count from logbook_drafts where owner_address = $1 and status = 'open' and created_at > $2", [me, new Date(now.getTime() - 3_600_000)]);
  if (Number(count) >= MAX_OPEN_DRAFTS_PER_HOUR) throw new ApiError(429, "TOO_MANY_DRAFTS", "Terlalu banyak draft. Coba lagi nanti.");

  const id = randomDraftId();
  await context.db.query(
    `insert into logbook_drafts (id, owner_address, operation, chain_id, contract_address, entry_id, hash_version, payload, created_at, expires_at)
     values ($1, $2, $3, $4, $5, $6, 'text-v1', $7::jsonb, $8, $9)`,
    [id, me, operation, context.deployment.chainId, context.deployment.address.toLowerCase(), entryId, JSON.stringify(payload), now, new Date(now.getTime() + context.draftTtlSeconds * 1000)]);

  const base = { draftId: id, operation, entryId, chainId: context.deployment.chainId, contractAddress: context.deployment.address, hashVersion: "text-v1" as const };
  if (operation === "create" || operation === "update") {
    const p = payload as ContentPayload;
    return { ...base, titleHash: p.titleHash, notesHash: p.notesHash, sessionDate: p.sessionDate };
  }
  if (operation === "review") {
    const p = payload as ReviewPayload;
    return { ...base, approve: p.approve, feedbackHash: p.feedbackHash, expectedNotesHash: p.expectedNotesHash };
  }
  return base;
}

type AssociateResult = { status: 200 | 202; data: { state: "pending" } | { state: "synced"; entryId: string; txHash: Hash } };
const pending = (): AssociateResult => ({ status: 202, data: { state: "pending" } });

async function markFailed(db: Queryable, id: string, code: string) {
  await db.query("update logbook_drafts set status = 'failed', failure_code = $2 where id = $1 and status <> 'synced'", [id, code]);
}

/** POST /api/logbook-drafts/:draftId/transaction — idempotent; safe to call before and after the receipt. */
export async function associateTransaction(context: ApiContext, session: Session, rawDraftId: string, body: Record<string, unknown>): Promise<AssociateResult> {
  if (!/^[\w-]{1,128}$/.test(rawDraftId)) throw notFound("Draft tidak ditemukan.");
  const txHash = parseHash(body.txHash, "txHash");
  if (body.chainId !== context.deployment.chainId || !sameAddress(parseAddress(body.contractAddress, "contractAddress"), context.deployment.address)) throw badRequest("chainId atau contractAddress tidak sesuai deployment.", "WRONG_DEPLOYMENT");

  const [draft] = await context.db.query<DraftRow>("select * from logbook_drafts where id = $1", [rawDraftId]);
  // Another user's draft looks exactly like a missing one (no enumeration).
  if (!draft || draft.owner_address !== session.address || draft.chain_id !== context.deployment.chainId || draft.contract_address !== context.deployment.address.toLowerCase()) throw notFound("Draft tidak ditemukan.");
  const payload = (typeof draft.payload === "string" ? JSON.parse(draft.payload) : draft.payload) as DraftPayload;

  if (draft.status === "synced") {
    if (draft.tx_hash === txHash) return { status: 200, data: { state: "synced", entryId: draft.synced_entry_id!, txHash } };
    throw conflict("Draft sudah tersinkron dengan transaksi lain.", "DRAFT_TX_CONFLICT");
  }
  if (draft.status === "failed" && draft.tx_hash === txHash) throw unprocessable("Transaksi ini sudah diperiksa dan tidak sesuai/gagal.", draft.failure_code ?? "TX_FAILED");

  const call = buildCall(draft.operation, draft.entry_id, payload);
  const pendingWrite: PendingWrite = {
    version: 1, chainId: context.deployment.chainId, address: context.deployment.address, account: session.address as Address,
    draftId: draft.id, operation: draft.operation, call, txHash, entryId: draft.entry_id,
  };

  // A different hash is only accepted when the earlier one never got mined (speed-up / replacement).
  if (draft.tx_hash && draft.tx_hash !== txHash) {
    if (await context.chain.getReceipt(draft.tx_hash as Hash)) throw conflict("Draft sudah terikat transaksi lain yang sudah masuk blok.", "DRAFT_TX_CONFLICT");
  }
  const transaction = await context.chain.getTransaction(txHash);
  if (!transaction) {
    if (!draft.tx_hash) {
      if (new Date(draft.expires_at).getTime() < context.now().getTime()) throw new ApiError(410, "DRAFT_EXPIRED", "Draft sudah kedaluwarsa.");
      await attachHash(context.db, draft.id, null, txHash, context.now());
    }
    return pending();
  }
  try { verifyWriteReceipt(pendingWrite, { status: "success", transactionHash: txHash, logs: [] }, transaction, context.abi); }
  catch (error) {
    if (!(error instanceof ReadError) || error.code !== "EVENT_MISSING") {
      // Wrong sender/target/value/calldata: not this draft's transaction. Do not bind it.
      throw unprocessable("Transaksi tidak sesuai draft (pengirim, kontrak, value, atau calldata).", "TX_MISMATCH");
    }
  }
  if (draft.tx_hash !== txHash) await attachHash(context.db, draft.id, draft.tx_hash, txHash, context.now());

  const receipt = await context.chain.getReceipt(txHash);
  if (!receipt) return pending();
  if (receipt.status !== "success") { await markFailed(context.db, draft.id, "TX_REVERTED"); throw unprocessable("Transaksi gagal (reverted) di blockchain.", "TX_REVERTED"); }
  const latest = await context.chain.blockNumber();
  if (latest - receipt.blockNumber + 1n < BigInt(context.confirmations)) return pending();

  let entryId: string;
  try { ({ entryId } = verifyWriteReceipt(pendingWrite, receipt, transaction, context.abi)); }
  catch { await markFailed(context.db, draft.id, "EVENT_MISSING"); throw unprocessable("Event logbook yang sesuai tidak ditemukan pada receipt.", "EVENT_MISSING"); }

  // For reviews, record which notes version the decision actually applied to
  // (reviewEntry has no expectedNotesHash argument; see handoff §13).
  let reviewedNotesHash: string | null = null;
  if (draft.operation === "review") {
    const atBlock = await context.chain.getEntry(BigInt(entryId), receipt.blockNumber);
    reviewedNotesHash = (atBlock?.notesHash ?? (payload as ReviewPayload).expectedNotesHash).toLowerCase();
  }

  await context.db.transaction(async (tx) => {
    const [locked] = await tx.query<{ status: string }>("select status from logbook_drafts where id = $1 for update", [draft.id]);
    if (locked?.status === "synced") return;
    const key = [context.deployment.chainId, context.deployment.address.toLowerCase(), entryId];
    const block = receipt.blockNumber.toString();
    if (draft.operation === "create") {
      const p = payload as ContentPayload;
      await tx.query(
        `insert into logbooks (chain_id, contract_address, entry_id, student_address, hash_version, title, title_hash, created_tx_hash)
         values ($1, $2, $3, $4, 'text-v1', $5, $6, $7) on conflict do nothing`, [...key, session.address, p.title, p.titleHash, txHash]);
    }
    if (draft.operation === "create" || draft.operation === "update") {
      const p = payload as ContentPayload;
      const [exists] = await tx.query("select 1 from logbooks where chain_id = $1 and contract_address = $2 and entry_id = $3", key);
      if (!exists) throw new ApiError(409, "LOGBOOK_UNKNOWN", "Logbook belum tercatat di backend; sinkronkan transaksi create terlebih dahulu.");
      await tx.query(
        `insert into logbook_note_versions (chain_id, contract_address, entry_id, operation, hash_version, notes, notes_hash, session_date, draft_id, tx_hash, block_number)
         values ($1, $2, $3, $4, 'text-v1', $5, $6, $7, $8, $9, $10) on conflict (chain_id, contract_address, tx_hash) do nothing`,
        [...key, draft.operation, p.notes, p.notesHash, p.sessionDate, draft.id, txHash, block]);
    } else if (draft.operation === "delete") {
      await tx.query("update logbooks set deleted_tx_hash = coalesce(deleted_tx_hash, $4), deleted_at = coalesce(deleted_at, now()) where chain_id = $1 and contract_address = $2 and entry_id = $3", [...key, txHash]);
    } else {
      const p = payload as ReviewPayload;
      const [exists] = await tx.query("select 1 from logbooks where chain_id = $1 and contract_address = $2 and entry_id = $3", key);
      if (!exists) throw new ApiError(409, "LOGBOOK_UNKNOWN", "Logbook belum tercatat di backend.");
      await tx.query(
        `insert into logbook_reviews (chain_id, contract_address, entry_id, reviewer_address, approve, hash_version, feedback, feedback_hash, expected_notes_hash, reviewed_notes_hash, draft_id, tx_hash, block_number)
         values ($1, $2, $3, $4, $5, 'text-v1', $6, $7, $8, $9, $10, $11, $12) on conflict (chain_id, contract_address, tx_hash) do nothing`,
        [...key, session.address, p.approve, p.feedback, p.feedbackHash, p.expectedNotesHash, reviewedNotesHash, draft.id, txHash, block]);
    }
    await tx.query("update logbook_drafts set status = 'synced', tx_hash = $2, synced_entry_id = $3, synced_at = now(), failure_code = null where id = $1", [draft.id, txHash, entryId]);
  });
  return { status: 200, data: { state: "synced", entryId, txHash } };
}

async function attachHash(db: Queryable, id: string, previous: string | null, txHash: Hash, now: Date) {
  try {
    const rows = await db.query(
      `update logbook_drafts set tx_hash = $3, status = 'submitted', submitted_at = $4, failure_code = null
        where id = $1 and status in ('open', 'submitted', 'failed') and tx_hash is not distinct from $2 returning id`, [id, previous, txHash, now]);
    if (!rows.length) throw conflict("Draft berubah bersamaan; ulangi permintaan.", "DRAFT_TX_CONFLICT");
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("Hash transaksi sudah dipakai draft lain.", "DRAFT_TX_CONFLICT");
    throw error;
  }
}
