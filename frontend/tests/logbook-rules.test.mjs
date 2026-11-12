import assert from "node:assert/strict";
import test from "node:test";
import { canDelete, canEdit, canReview, jakartaToday, normalizeText, textLength, validateLogbook, validateFeedback } from "../.test-build/lib/logbook-rules.js";

test("text-v1 handles decomposed Unicode, Windows newlines and outer whitespace", () => {
  assert.equal(normalizeText("  Cafe\u0301\r\nA  B\rC  "), "Café\nA  B\nC");
  assert.equal(textLength("😀"), 1);
});
test("title boundary counts code points after normalization", () => {
  const input = { title: "😀".repeat(150), notes: "  catatan  ", sessionDate: "2026-11-13" };
  assert.deepEqual(validateLogbook(input, "2026-11-13"), {});
  assert.ok(validateLogbook({ ...input, title: input.title + "😀" }, "2026-11-13").title);
  assert.ok(validateLogbook({ ...input, notes: " \r\n " }, "2026-11-13").notes);
  assert.ok(validateLogbook({ ...input, notes: "x".repeat(10001) }, "2026-11-13").notes);
});
test("dates reject rollover dates, empty/future dates and nonpositive Jakarta timestamp", () => {
  const input = { title: "Judul", notes: "Catatan", sessionDate: "2026-02-30" };
  for (const sessionDate of ["2026-02-30", "", "2026-11-14", "1970-01-01"]) {
    assert.ok(validateLogbook({ ...input, sessionDate }, "2026-11-13").sessionDate);
  }
  assert.deepEqual(validateLogbook({ ...input, sessionDate: "2024-02-29" }, "2026-11-13"), {});
  assert.equal(jakartaToday(new Date("2026-11-12T17:01:00Z")), "2026-11-13");
});
test("Approved and deleted are locked; Rejected can resubmit but cannot delete", () => {
  assert.equal(canEdit({ status: "Pending", isDeleted: false }), true);
  assert.equal(canDelete({ status: "Pending", isDeleted: false }), true);
  assert.equal(canEdit({ status: "Rejected", isDeleted: false }), true);
  assert.equal(canDelete({ status: "Rejected", isDeleted: false }), false);
  for (const entry of [{ status: "Approved", isDeleted: false }, { status: "Pending", isDeleted: true }, { status: "Rejected", isDeleted: true }]) {
    assert.equal(canEdit(entry), false);
    assert.equal(canDelete(entry), false);
  }
});

test("review requires Pending, active entry and matching supervisor", () => {
  const reviewer = "0xAbC";
  assert.equal(canReview({ status: "Pending", isDeleted: false }, "0xabc", reviewer), true);
  assert.equal(canReview({ status: "Pending", isDeleted: false }, undefined, reviewer), false);
  assert.equal(canReview({ status: "Pending", isDeleted: false }, "0xdef", reviewer), false);
  for (const entry of [{ status: "Approved", isDeleted: false }, { status: "Rejected", isDeleted: false }, { status: "Pending", isDeleted: true }]) {
    assert.equal(canReview(entry, "0xabc", reviewer), false);
  }
});
test("reject requires normalized feedback; approval allows empty; both enforce Unicode limit", () => {
  assert.ok(validateFeedback(" \r\n ", false));
  assert.equal(validateFeedback("", true), null);
  assert.equal(validateFeedback("😀".repeat(5000), false), null);
  assert.ok(validateFeedback("😀".repeat(5001), true));
  assert.ok(validateFeedback("x".repeat(5001), false));
});
