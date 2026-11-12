// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "@openzeppelin/contracts/access/AccessControl.sol";

// Manages role-based access control and supervisor assignments for BimbinganChain
contract BimbinganAccess is AccessControl {
    bytes32 public constant SUPERVISOR_ROLE = keccak256("SUPERVISOR_ROLE");
    bytes32 public constant STUDENT_ROLE = keccak256("STUDENT_ROLE");
    bytes32 public constant VIEWER_ROLE = keccak256("VIEWER_ROLE");

    // Mapping from student address to assigned supervisor address
    mapping(address => address) public supervisorOf;

    event SupervisorAssigned(address indexed student, address indexed supervisor);

    // Modifier to restrict access to the assigned supervisor of a student
    modifier onlyAssignedSupervisor(address student) {
        require(supervisorOf[student] == msg.sender, "Caller is not the assigned supervisor");
        _;
    }

    // Sets up initial roles, the contract deployer is granted DEFAULT_ADMIN_ROLE
    constructor(address defaultAdmin) {
        _grantRole(DEFAULT_ADMIN_ROLE, defaultAdmin);
    }

    // Assigns a supervisor to a student.
    // @param student -> The address of the student.
    // @param supervisor -> The address of the supervisor.
    function assignSupervisor(address student, address supervisor) 
        external 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        require(student != address(0), "Invalid student address");
        require(supervisor != address(0), "Invalid supervisor address");
        require(hasRole(SUPERVISOR_ROLE, supervisor), "Target address lacks SUPERVISOR_ROLE");
        require(hasRole(STUDENT_ROLE, student), "Target address lacks STUDENT_ROLE");

        supervisorOf[student] = supervisor;
        emit SupervisorAssigned(student, supervisor);
    }
}