// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "remix_tests.sol";
import "../contracts/BimbinganChain.sol";

contract BimbinganChainTest {
    BimbinganChain chain;
    address constant OTHER_SUPERVISOR = address(0x3333);

    function beforeAll() public {
        chain = new BimbinganChain(address(this));
        chain.grantRole(chain.SUPERVISOR_ROLE(), OTHER_SUPERVISOR);
    }

    function test1RevertUnauthorizedCreate() public {
        // address(this) does not hold STUDENT_ROLE yet
        try chain.createEntry(keccak256("T"), keccak256("N"), uint64(block.timestamp)) {
            Assert.ok(false, "non-student allowed");
        } catch {
            Assert.ok(true, "blocked non-student");
        }
    }

    function test2CreateEntryAsStudent() public {
        chain.grantRole(chain.STUDENT_ROLE(), address(this));

        uint256 id = chain.createEntry(keccak256("T1"), keccak256("N1"), uint64(block.timestamp));
        Assert.equal(id, uint256(1), "bad id");

        BimbinganChain.LogEntry memory e = chain.getEntry(1);
        Assert.equal(e.student, address(this), "bad student");
        Assert.equal(uint256(e.status), uint256(BimbinganChain.Status.Pending), "not pending");
    }

    function test3RevertWrongSupervisorReview() public {
        chain.grantRole(chain.SUPERVISOR_ROLE(), address(this));
        chain.assignSupervisor(address(this), OTHER_SUPERVISOR);

        // OTHER_SUPERVISOR is assigned, so address(this) must revert
        try chain.reviewEntry(1, true, keccak256("Unauthorized")) {
            Assert.ok(false, "wrong supervisor allowed");
        } catch {
            Assert.ok(true, "blocked wrong supervisor");
        }
    }

    function test4ApproveAndImmutableLock() public {
        chain.assignSupervisor(address(this), address(this));
        chain.reviewEntry(1, true, keccak256("Approved"));

        BimbinganChain.LogEntry memory e = chain.getEntry(1);
        Assert.equal(uint256(e.status), uint256(BimbinganChain.Status.Approved), "not approved");

        try chain.updateEntry(1, keccak256("Edit"), uint64(block.timestamp)) {
            Assert.ok(false, "edited approved");
        } catch {
            Assert.ok(true, "locked approved update");
        }

        try chain.deleteEntry(1) {
            Assert.ok(false, "deleted approved");
        } catch {
            Assert.ok(true, "locked approved delete");
        }
    }

    function test5RejectResubmitAndDeleteFlow() public {
        uint256 id2 = chain.createEntry(keccak256("T2"), keccak256("N1"), uint64(block.timestamp));
        Assert.equal(id2, uint256(2), "bad id2");

        try chain.reviewEntry(2, false, bytes32(0)) {
            Assert.ok(false, "empty feedback allowed");
        } catch {
            Assert.ok(true, "enforced feedback");
        }

        chain.reviewEntry(2, false, keccak256("Fix"));
        Assert.equal(uint256(chain.getEntry(2).status), uint256(BimbinganChain.Status.Rejected), "not rejected");

        chain.updateEntry(2, keccak256("N2"), uint64(block.timestamp));
        BimbinganChain.LogEntry memory e2 = chain.getEntry(2);
        Assert.equal(uint256(e2.status), uint256(BimbinganChain.Status.Pending), "not reset");
        Assert.equal(e2.reviewer, address(0), "reviewer not cleared");

        chain.deleteEntry(2);
        Assert.equal(chain.getEntry(2).isDeleted, true, "not deleted");

        try chain.reviewEntry(2, true, keccak256("Late")) {
            Assert.ok(false, "reviewed deleted");
        } catch {
            Assert.ok(true, "locked deleted entry");
        }
    }
}