import { keccak256, stringToHex, zeroHash } from "viem";
import { normalizeText } from "./logbook-rules.ts";
import type { ChainEntry, Deployment, Hash, LogbookContent, ReadEntry, VerifiedField } from "../types/integration.ts";

export function hashText(value: string): Hash { return keccak256(stringToHex(normalizeText(value))); }
export function verifyContent(chain: ChainEntry, content: LogbookContent | null, deployment: Deployment): ReadEntry {
  const bound = content?.hashVersion === "text-v1" && content.entryId === chain.id.toString()
    && content.chainId === deployment.chainId && content.contractAddress.toLowerCase() === deployment.address.toLowerCase();
  function field(value: string | null | undefined, declared: Hash | null | undefined, expected: Hash, optional = false): VerifiedField {
    if (!content) return { value: null, integrity: optional && expected === zeroHash ? "verified" : "missing" };
    if (!bound) return { value: null, integrity: "mismatch" };
    if (optional && expected === zeroHash) {
      return { value: null, integrity: (!value || !normalizeText(value)) && (!declared || declared === zeroHash) ? "verified" : "mismatch" };
    }
    if (value == null) return { value: null, integrity: "missing" };
    const matches = !!declared && declared.toLowerCase() === expected.toLowerCase() && hashText(value).toLowerCase() === expected.toLowerCase();
    return { value: matches ? normalizeText(value) : null, integrity: matches ? "verified" : "mismatch" };
  }
  return { chain, content: {
    title: field(content?.title, content?.titleHash, chain.titleHash),
    notes: field(content?.notes, content?.notesHash, chain.notesHash),
    feedback: field(content?.feedback, content?.feedbackHash, chain.feedbackHash, true),
  } };
}
