// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "remix_tests.sol";
import "../contracts/BimbinganAccess.sol";

contract BimbinganAccessTest {
    BimbinganAccess access;

    address constant OTHER_ADMIN = address(0x1111);
    address constant STUDENT = address(0x2222);
    address constant SUPERVISOR = address(0x3333);
    address constant VIEWER = address(0x4444);

    function beforeAll() public {
        access = new BimbinganAccess(address(this));
    }

    function testGrantRoles() public {
        access.grantRole(access.STUDENT_ROLE(), STUDENT);
        access.grantRole(access.SUPERVISOR_ROLE(), SUPERVISOR);
        access.grantRole(access.VIEWER_ROLE(), VIEWER);

        Assert.equal(access.hasRole(access.STUDENT_ROLE(), STUDENT), true, "Student role failed");
        Assert.equal(access.hasRole(access.SUPERVISOR_ROLE(), SUPERVISOR), true, "Supervisor role failed");
        Assert.equal(access.hasRole(access.VIEWER_ROLE(), VIEWER), true, "Viewer role failed");
    }

    function testAssignSupervisorSuccess() public {
        access.assignSupervisor(STUDENT, SUPERVISOR);
        Assert.equal(access.supervisorOf(STUDENT), SUPERVISOR, "Supervisor mapping mismatch");
    }

    function testRevertSwappedRoles() public {
        try access.assignSupervisor(SUPERVISOR, STUDENT) {
            Assert.ok(false, "Should revert when student/supervisor roles are swapped");
        } catch {
            Assert.ok(true, "Correctly reverted on swapped roles");
        }
    }

    function testRevertZeroAddress() public {
        try access.assignSupervisor(address(0), SUPERVISOR) {
            Assert.ok(false, "Should revert on zero address");
        } catch {
            Assert.ok(true, "Correctly reverted on zero address");
        }
    }

    function testRevertUnauthorizedAdminCall() public {
        access.grantRole(access.DEFAULT_ADMIN_ROLE(), OTHER_ADMIN);
        access.renounceRole(access.DEFAULT_ADMIN_ROLE(), address(this));

        try access.assignSupervisor(STUDENT, SUPERVISOR) {
            Assert.ok(false, "Non-admin should not be able to assign supervisor");
        } catch {
            Assert.ok(true, "Correctly blocked non-admin caller");
        }
    }
}