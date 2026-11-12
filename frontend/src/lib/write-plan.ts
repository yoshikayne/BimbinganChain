import { zeroHash } from "viem";
import { hashText } from "./content-integrity.ts";
import { entryId } from "./read-api.ts";
import { ReadError } from "./read-errors.ts";
import { jakartaToday, normalizeText, validateFeedback, validateLogbook } from "./logbook-rules.ts";
import type { ContractCall, PreparedWrite, WriteIntent } from "../types/transactions.ts";

export function prepareWrite(intent: WriteIntent): PreparedWrite {
  if (!intent || typeof intent !== "object" || !["create", "update", "delete", "review"].includes(intent.operation)) throw new ReadError("INVALID_INPUT", "Operasi logbook tidak valid.");
  if (intent.operation === "review" && (typeof intent.approve !== "boolean" || typeof intent.feedback !== "string")) throw new ReadError("INVALID_INPUT", "Keputusan review atau feedback tidak valid.");
  if ((intent.operation === "create" || intent.operation === "update") && [intent.title, intent.notes, intent.sessionDate].some((field) => typeof field !== "string")) throw new ReadError("INVALID_INPUT", "Judul, catatan, dan tanggal harus berupa teks.");
  if (intent.operation === "delete") {
    const id = entryId(intent.entryId).toString();
    return { operation: "delete", entryId: id, hashVersion: "text-v1", call: { functionName: "deleteEntry", args: [id] } };
  }
  if (intent.operation === "review") {
    const id = entryId(intent.entryId).toString();
    const error = validateFeedback(intent.feedback, intent.approve);
    if (error) throw new ReadError("INVALID_INPUT", error);
    if (!/^0x[\da-fA-F]{64}$/.test(intent.expectedNotesHash)) throw new ReadError("INVALID_INPUT", "Hash catatan yang direview wajib tersedia.");
    const feedback = normalizeText(intent.feedback) || null;
    const feedbackHash = feedback ? hashText(feedback) : zeroHash;
    return { operation: "review", entryId: id, hashVersion: "text-v1", feedback, feedbackHash, expectedNotesHash: intent.expectedNotesHash,
      call: { functionName: "reviewEntry", args: [id, intent.approve, feedbackHash] } };
  }
  const errors = validateLogbook(intent, jakartaToday());
  if (Object.keys(errors).length) throw new ReadError("INVALID_INPUT", Object.values(errors)[0]!);
  const title = normalizeText(intent.title), notes = normalizeText(intent.notes);
  const sessionDate = BigInt(Date.parse(`${intent.sessionDate}T00:00:00+07:00`) / 1000).toString();
  const titleHash = hashText(title), notesHash = hashText(notes);
  const id = intent.operation === "update" ? entryId(intent.entryId).toString() : null;
  return { operation: intent.operation, entryId: id, hashVersion: "text-v1", title, notes, titleHash, notesHash, sessionDate,
    call: id ? { functionName: "updateEntry", args: [id, notesHash, sessionDate] } : { functionName: "createEntry", args: [titleHash, notesHash, sessionDate] } };
}
export function decodeCall(call: ContractCall): { functionName: ContractCall["functionName"]; args: readonly unknown[] } {
  if (!call || typeof call !== "object" || !Array.isArray(call.args)) throw new ReadError("INVALID_CALL", "Format pemanggilan kontrak tidak valid.");
  const args = call.args;
  const hash = (value: unknown) => typeof value === "string" && /^0x[\da-fA-F]{64}$/.test(value);
  const uint64 = (value: unknown) => typeof value === "string" && /^[1-9]\d*$/.test(value) && value.length < 21 && BigInt(value) < 2n ** 64n;
  if (call.functionName === "createEntry" && args.length === 3 && hash(args[0]) && hash(args[1]) && uint64(args[2])) return { functionName: call.functionName, args: [args[0], args[1], BigInt(args[2])] };
  if (call.functionName === "updateEntry" && args.length === 3 && typeof args[0] === "string" && hash(args[1]) && uint64(args[2])) return { functionName: call.functionName, args: [entryId(args[0]), args[1], BigInt(args[2])] };
  if (call.functionName === "deleteEntry" && args.length === 1 && typeof args[0] === "string") return { functionName: call.functionName, args: [entryId(args[0])] };
  if (call.functionName === "reviewEntry" && args.length === 3 && typeof args[0] === "string" && typeof args[1] === "boolean" && hash(args[2])) return { functionName: call.functionName, args: [entryId(args[0]), args[1], args[2]] };
  throw new ReadError("INVALID_CALL", "Format pemanggilan kontrak tidak valid.");
}
