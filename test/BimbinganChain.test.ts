import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";

// Scope: core logic, state transitions, and !isDeleted guards.
// Roles, ownership checks, and events are tested by the
// Security & Deployment Lead once those are added.

const Status = { Pending: 0, Approved: 1, Rejected: 2 } as const;
const h = (s: string) => ethers.keccak256(ethers.toUtf8Bytes(s));

/** A valid session date: one hour before the latest block. */
const pastDate = async () => (await time.latest()) - 3600;

async function deployFixture() {
  const [student, student2, reviewer] = await ethers.getSigners();
  const bc = await ethers.deployContract("BimbinganChain");
  return { bc, student, student2, reviewer };
}

type Fixture = Awaited<ReturnType<typeof deployFixture>>;

/** Creates an entry as `who` (default: student) and returns its id. */
async function create(f: Fixture, label = "notes-v1", who = f.student, title = `title-${label}`) {
  await f.bc.connect(who).createEntry(h(title), h(label), await pastDate());
  return await f.bc.entryCount();
}

describe("BimbinganChain (core logic)", () => {
  // -------------------------------------------------------------------
  describe("createEntry", () => {
    it("stores a Pending entry with the caller as student", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      const date = await pastDate();
      const titleHash = h("chapter 1");
      const hash = h("session 1");

      await bc.connect(student).createEntry(titleHash, hash, date);

      const e = await bc.getEntry(1);
      expect(e.id).to.equal(1);
      expect(e.student).to.equal(student.address);
      expect(e.titleHash).to.equal(titleHash);
      expect(e.notesHash).to.equal(hash);
      expect(e.sessionDate).to.equal(date);
      expect(e.status).to.equal(Status.Pending);
      expect(e.isDeleted).to.equal(false);
      expect(e.reviewer).to.equal(ethers.ZeroAddress);
      expect(e.feedbackHash).to.equal(ethers.ZeroHash);
      expect(e.reviewedAt).to.equal(0);
      expect(e.createdAt).to.equal(await time.latest());
      expect(e.updatedAt).to.equal(e.createdAt);
    });

    it("assigns incrementing ids and tracks ids per student", async () => {
      const f = await loadFixture(deployFixture);
      await create(f, "a", f.student);
      await create(f, "b", f.student2);
      await create(f, "c", f.student);

      expect(await f.bc.entryCount()).to.equal(3);
      expect([...(await f.bc.getStudentEntryIds(f.student.address))]).to.deep.equal([1n, 3n]);
      expect([...(await f.bc.getStudentEntryIds(f.student2.address))]).to.deep.equal([2n]);
    });

    it("rejects an empty title hash", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      await expect(
        bc.connect(student).createEntry(ethers.ZeroHash, h("notes"), await pastDate()),
      ).to.be.revertedWithCustomError(bc, "InvalidHash");
    });

    it("rejects an empty notes hash", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      await expect(
        bc.connect(student).createEntry(h("title"), ethers.ZeroHash, await pastDate()),
      ).to.be.revertedWithCustomError(bc, "InvalidHash");
    });

    it("rejects a zero or far-future session date", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(bc.connect(student).createEntry(h("title"), h("x"), 0))
        .to.be.revertedWithCustomError(bc, "InvalidSessionDate");
      await expect(bc.connect(student).createEntry(h("title"), h("x"), now + 2 * 24 * 3600))
        .to.be.revertedWithCustomError(bc, "InvalidSessionDate");
    });

    it("allows a session date slightly in the future (timezone skew)", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(bc.connect(student).createEntry(h("title"), h("x"), now + 3600)).to.not.be.reverted;
    });
  });

  // -------------------------------------------------------------------
  describe("updateEntry", () => {
    it("updates hash, date and updatedAt on a Pending entry", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f, "old");
      const before = await f.bc.getEntry(id);

      await time.increase(60);
      const newHash = h("new");
      const newDate = (await time.latest()) - 100;
      await f.bc.connect(f.student).updateEntry(id, newHash, newDate);

      const e = await f.bc.getEntry(id);
      expect(e.notesHash).to.equal(newHash);
      expect(e.sessionDate).to.equal(newDate);
      expect(e.updatedAt).to.equal(await time.latest());
      expect(e.createdAt).to.equal(before.createdAt);
      expect(e.status).to.equal(Status.Pending);
    });

    it("is blocked after the entry is APPROVED, and the stored hash is unchanged", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f, "original");
      await f.bc.connect(f.reviewer).reviewEntry(id, true, ethers.ZeroHash);

      await expect(f.bc.connect(f.student).updateEntry(id, h("tamper"), await pastDate()))
        .to.be.revertedWithCustomError(f.bc, "EntryNotPending")
        .withArgs(id, Status.Approved);
      expect((await f.bc.getEntry(id)).notesHash).to.equal(h("original"));
    });

    it("allows resubmitting a REJECTED entry and resets review fields", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f, "v1");
      await f.bc.connect(f.reviewer).reviewEntry(id, false, h("redo chapter 2"));

      await time.increase(60);
      const newHash = h("v2");
      const newDate = (await time.latest()) - 100;
      await f.bc.connect(f.student).updateEntry(id, newHash, newDate);

      const e = await f.bc.getEntry(id);
      expect(e.notesHash).to.equal(newHash);
      expect(e.sessionDate).to.equal(newDate);
      expect(e.status).to.equal(Status.Pending);
      expect(e.reviewer).to.equal(ethers.ZeroAddress);
      expect(e.feedbackHash).to.equal(ethers.ZeroHash);
      expect(e.reviewedAt).to.equal(0);
      expect(e.updatedAt).to.equal(await time.latest());
    });

    it("is blocked after the entry is deleted", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f, "deleted-entry");
      await f.bc.connect(f.student).deleteEntry(id);

      await expect(f.bc.connect(f.student).updateEntry(id, h("tamper"), await pastDate()))
        .to.be.revertedWithCustomError(f.bc, "EntryDeleted")
        .withArgs(id);
      expect((await f.bc.getEntry(id)).notesHash).to.equal(h("deleted-entry"));
    });

    it("reverts for a non-existent entry", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      await expect(bc.connect(student).updateEntry(999, h("x"), await pastDate()))
        .to.be.revertedWithCustomError(bc, "EntryNotFound");
    });

    it("rejects an empty hash and an invalid date", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      await expect(f.bc.connect(f.student).updateEntry(id, ethers.ZeroHash, await pastDate()))
        .to.be.revertedWithCustomError(f.bc, "InvalidHash");
      await expect(f.bc.connect(f.student).updateEntry(id, h("x"), 0))
        .to.be.revertedWithCustomError(f.bc, "InvalidSessionDate");
    });
  });

  // -------------------------------------------------------------------
  describe("deleteEntry (soft delete)", () => {
    it("sets isDeleted but keeps all data on-chain", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f, "keep-me");

      await time.increase(60);
      await f.bc.connect(f.student).deleteEntry(id);

      const e = await f.bc.getEntry(id);
      expect(e.isDeleted).to.equal(true);
      expect(e.notesHash).to.equal(h("keep-me"));
      expect(e.student).to.equal(f.student.address);
      expect(e.status).to.equal(Status.Pending);
      expect(e.updatedAt).to.equal(await time.latest());
    });

    it("keeps the deleted entry visible in the student's list", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      await f.bc.connect(f.student).deleteEntry(id);

      expect([...(await f.bc.getStudentEntryIds(f.student.address))]).to.deep.equal([id]);
      const page = await f.bc.getStudentEntries(f.student.address, 0, 10);
      expect(page).to.have.length(1);
      expect(page[0].isDeleted).to.equal(true);
    });

    it("cannot delete an already deleted entry", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      await f.bc.connect(f.student).deleteEntry(id);

      await expect(f.bc.connect(f.student).deleteEntry(id))
        .to.be.revertedWithCustomError(f.bc, "EntryDeleted")
        .withArgs(id);
    });

    it("is blocked after the entry is APPROVED or REJECTED", async () => {
      const f = await loadFixture(deployFixture);
      const a = await create(f, "a");
      const r = await create(f, "r");
      await f.bc.connect(f.reviewer).reviewEntry(a, true, ethers.ZeroHash);
      await f.bc.connect(f.reviewer).reviewEntry(r, false, h("redo"));

      await expect(f.bc.connect(f.student).deleteEntry(a))
        .to.be.revertedWithCustomError(f.bc, "EntryNotPending");
      await expect(f.bc.connect(f.student).deleteEntry(r))
        .to.be.revertedWithCustomError(f.bc, "EntryNotPending");
      expect((await f.bc.getEntry(a)).isDeleted).to.equal(false);
    });

    it("reverts for a non-existent entry", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      await expect(bc.connect(student).deleteEntry(42))
        .to.be.revertedWithCustomError(bc, "EntryNotFound");
    });
  });

  // -------------------------------------------------------------------
  describe("reviewEntry", () => {
    it("approves a Pending entry and records reviewer and timestamps", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);

      await time.increase(60);
      await f.bc.connect(f.reviewer).reviewEntry(id, true, ethers.ZeroHash);

      const e = await f.bc.getEntry(id);
      expect(e.status).to.equal(Status.Approved);
      expect(e.reviewer).to.equal(f.reviewer.address);
      expect(e.reviewedAt).to.equal(await time.latest());
      expect(e.updatedAt).to.equal(e.reviewedAt);
      expect(e.feedbackHash).to.equal(ethers.ZeroHash);
    });

    it("stores the feedback hash when approving with feedback", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      await f.bc.connect(f.reviewer).reviewEntry(id, true, h("well done"));
      expect((await f.bc.getEntry(id)).feedbackHash).to.equal(h("well done"));
    });

    it("rejects a Pending entry with feedback", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      const fb = h("needs more evidence");

      await f.bc.connect(f.reviewer).reviewEntry(id, false, fb);

      const e = await f.bc.getEntry(id);
      expect(e.status).to.equal(Status.Rejected);
      expect(e.feedbackHash).to.equal(fb);
      expect(e.reviewer).to.equal(f.reviewer.address);
    });

    it("requires feedback when rejecting", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      await expect(f.bc.connect(f.reviewer).reviewEntry(id, false, ethers.ZeroHash))
        .to.be.revertedWithCustomError(f.bc, "FeedbackRequired");
      expect((await f.bc.getEntry(id)).status).to.equal(Status.Pending);
    });

    it("cannot review twice: approved and rejected are final", async () => {
      const f = await loadFixture(deployFixture);
      const a = await create(f, "a");
      const r = await create(f, "r");
      await f.bc.connect(f.reviewer).reviewEntry(a, true, ethers.ZeroHash);
      await f.bc.connect(f.reviewer).reviewEntry(r, false, h("redo"));

      await expect(f.bc.connect(f.reviewer).reviewEntry(a, false, h("changed my mind")))
        .to.be.revertedWithCustomError(f.bc, "EntryNotPending");
      await expect(f.bc.connect(f.reviewer).reviewEntry(r, true, ethers.ZeroHash))
        .to.be.revertedWithCustomError(f.bc, "EntryNotPending");
      expect((await f.bc.getEntry(a)).status).to.equal(Status.Approved);
      expect((await f.bc.getEntry(r)).status).to.equal(Status.Rejected);
    });

    it("cannot review a deleted entry", async () => {
      const f = await loadFixture(deployFixture);
      const id = await create(f);
      await f.bc.connect(f.student).deleteEntry(id);

      await expect(f.bc.connect(f.reviewer).reviewEntry(id, true, ethers.ZeroHash))
        .to.be.revertedWithCustomError(f.bc, "EntryDeleted")
        .withArgs(id);
      expect((await f.bc.getEntry(id)).status).to.equal(Status.Pending);
    });

    it("reverts for a non-existent entry", async () => {
      const { bc, reviewer } = await loadFixture(deployFixture);
      await expect(bc.connect(reviewer).reviewEntry(7, true, ethers.ZeroHash))
        .to.be.revertedWithCustomError(bc, "EntryNotFound");
    });
  });

  // -------------------------------------------------------------------
  describe("view getters", () => {
    it("getEntry reverts for id 0 and unknown ids", async () => {
      const { bc } = await loadFixture(deployFixture);
      await expect(bc.getEntry(0)).to.be.revertedWithCustomError(bc, "EntryNotFound");
      await expect(bc.getEntry(1)).to.be.revertedWithCustomError(bc, "EntryNotFound");
    });

    it("getStudentEntryIds is empty for an address with no entries", async () => {
      const { bc, student } = await loadFixture(deployFixture);
      expect(await bc.getStudentEntryIds(student.address)).to.have.length(0);
    });

    it("getPendingEntryIds returns only Pending, non-deleted entries for that student", async () => {
      const f = await loadFixture(deployFixture);
      expect(await f.bc.getPendingEntryIds(f.student.address)).to.have.length(0);

      const id1 = await create(f, "pending-1", f.student);
      const id2 = await create(f, "approved", f.student);
      const id3 = await create(f, "rejected", f.student);
      const id4 = await create(f, "deleted", f.student);
      await create(f, "other-student", f.student2);
      const id6 = await create(f, "pending-2", f.student);

      await f.bc.connect(f.reviewer).reviewEntry(id2, true, ethers.ZeroHash);
      await f.bc.connect(f.reviewer).reviewEntry(id3, false, h("fix"));
      await f.bc.connect(f.student).deleteEntry(id4);

      expect([...(await f.bc.getPendingEntryIds(f.student.address))]).to.deep.equal([id1, id6]);

      // Resubmitting rejected id3 brings it back into pending ids
      await f.bc.connect(f.student).updateEntry(id3, h("fixed"), await pastDate());
      expect([...(await f.bc.getPendingEntryIds(f.student.address))]).to.deep.equal([id1, id3, id6]);
    });

    it("getStudentEntries paginates correctly", async () => {
      const f = await loadFixture(deployFixture);
      for (let i = 0; i < 3; i++) await create(f, `n${i}`);

      const first = await f.bc.getStudentEntries(f.student.address, 0, 2);
      expect(first.map((e) => e.id)).to.deep.equal([1n, 2n]);

      const rest = await f.bc.getStudentEntries(f.student.address, 2, 10);
      expect(rest.map((e) => e.id)).to.deep.equal([3n]);

      expect(await f.bc.getStudentEntries(f.student.address, 3, 10)).to.have.length(0);
      expect(await f.bc.getStudentEntries(f.student.address, 0, 0)).to.have.length(0);
    });

    it("getStudentEntries only returns that student's entries", async () => {
      const f = await loadFixture(deployFixture);
      await create(f, "mine", f.student);
      await create(f, "theirs", f.student2);

      const page = await f.bc.getStudentEntries(f.student2.address, 0, 10);
      expect(page).to.have.length(1);
      expect(page[0].student).to.equal(f.student2.address);
    });
  });
});