// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import "./BimbinganAccess.sol";

contract BimbinganChain is BimbinganAccess {
    enum Status {
        Pending,
        Approved,
        Rejected
    }

    struct LogEntry {
        uint256 id;
        address student;
        address reviewer;
        Status status;
        bytes32 titleHash;
        bytes32 notesHash;
        bytes32 feedbackHash;
        uint64 sessionDate;
        uint64 createdAt;
        uint64 updatedAt;
        uint64 reviewedAt;
        bool isDeleted;
    }

    // Timezone shenanigans
    uint256 public constant TZ_SKEW = 1 days;
    // From 1
    uint256 public entryCount;

    mapping(uint256 => LogEntry) private _entries;
    mapping(address => uint256[]) private _studentEntryIds;

    event EntryCreated(uint256 indexed entryId, address indexed student, bytes32 titleHash, uint64 sessionDate);
    event EntryUpdated(uint256 indexed entryId, address indexed student, bytes32 newNotesHash, uint64 newSessionDate);
    event EntryDeletedEvent(uint256 indexed entryId, address indexed student);
    event EntryReviewed(
        uint256 indexed entryId,
        address indexed student,
        address indexed reviewer,
        Status status,
        bytes32 feedbackHash
    );

    error EntryNotFound(uint256 entryId);
    error EntryNotPending(uint256 entryId, Status current);
    error EntryDeleted(uint256 entryId);
    error InvalidHash();
    error InvalidSessionDate();
    error FeedbackRequired();
    error NotEntryOwner(uint256 entryId, address caller);
    error NotAssignedSupervisor(address student, address caller);

    constructor(address defaultAdmin) BimbinganAccess(defaultAdmin) {
        require(defaultAdmin != address(0), "Invalid admin address");
    }

    // Writes
    // --------------------------------------------------------------------------
    function createEntry(bytes32 titleHash, bytes32 notesHash, uint64 sessionDate) 
        external 
        onlyRole(STUDENT_ROLE) 
        returns (uint256 entryId) 
        {
            if (titleHash == bytes32(0)) revert InvalidHash();
            _validateContent(notesHash, sessionDate);

            entryId = ++entryCount;
            uint64 nowTs = uint64(block.timestamp);

            LogEntry storage e = _entries[entryId];
            e.id = entryId;
            e.student = msg.sender;
            e.sessionDate = sessionDate;
            e.createdAt = nowTs;
            e.status = Status.Pending;
            e.titleHash = titleHash;
            e.notesHash = notesHash;
            e.updatedAt = nowTs;

            _studentEntryIds[msg.sender].push(entryId);
            emit EntryCreated(entryId, msg.sender, titleHash, sessionDate);
        }

    function updateEntry(uint256 entryId, bytes32 newNotesHash, uint64 newSessionDate) 
        external 
        onlyRole(STUDENT_ROLE)
        {
            LogEntry storage e = _load(entryId);
            if(e.student != msg.sender) revert NotEntryOwner(entryId, msg.sender);
            _requireNotDeleted(e);
            if (e.status != Status.Pending && e.status != Status.Rejected) {
                revert EntryNotPending(e.id, e.status);
            }
            _validateContent(newNotesHash, newSessionDate);

            e.notesHash = newNotesHash;
            e.sessionDate = newSessionDate;
            e.status = Status.Pending;
            e.reviewer = address(0);
            e.feedbackHash = bytes32(0);
            e.reviewedAt = 0;
            e.updatedAt = uint64(block.timestamp);

            emit EntryUpdated(entryId, msg.sender, newNotesHash, newSessionDate);
        }

    function deleteEntry(uint256 entryId) 
        external
        onlyRole(STUDENT_ROLE) {
            LogEntry storage e = _load(entryId);
            if(e.student != msg.sender) revert NotEntryOwner(entryId, msg.sender);
            _requireNotDeleted(e);
            _requirePending(e);

            e.isDeleted = true;
            e.updatedAt = uint64(block.timestamp);

            emit EntryDeletedEvent(entryId, msg.sender);
        }

    function reviewEntry(uint256 entryId, bool approve, bytes32 feedbackHash) 
        external 
        onlyRole(SUPERVISOR_ROLE) {
            LogEntry storage e = _load(entryId);
            if(supervisorOf[e.student] != msg.sender) revert NotAssignedSupervisor(e.student, msg.sender);
            _requireNotDeleted(e);
            _requirePending(e);
            if (!approve && feedbackHash == bytes32(0)) revert FeedbackRequired();

            uint64 nowTs = uint64(block.timestamp);
            e.status = approve ? Status.Approved : Status.Rejected;
            e.reviewer = msg.sender;
            e.feedbackHash = feedbackHash;
            e.reviewedAt = nowTs;
            e.updatedAt = nowTs;

            emit EntryReviewed(entryId, e.student, msg.sender, e.status, feedbackHash);
        }

    // Getters
    // --------------------------------------------------------------------------
    function getEntry(uint256 entryId) external view returns (LogEntry memory) {
        return _load(entryId);
    }

    function getStudentEntryIds(address student) external view returns (uint256[] memory) {
        return _studentEntryIds[student];
    }

    function getPendingEntryIds(address student) external view returns (uint256[] memory pendingIds) {
        uint256[] storage ids = _studentEntryIds[student];
        uint256 total = ids.length;
        uint256 count;

        for (uint256 i = 0; i < total; i++) {
            LogEntry storage e = _entries[ids[i]];
            if (e.status == Status.Pending && !e.isDeleted) {
                count++;
            }
        }

        pendingIds = new uint256[](count);
        uint256 idx;
        for (uint256 i = 0; i < total; i++) {
            uint256 id = ids[i];
            LogEntry storage e = _entries[id];
            if (e.status == Status.Pending && !e.isDeleted) {
                pendingIds[idx++] = id;
            }
        }
    }

    function getStudentEntries(address student, uint256 offset, uint256 limit) external view returns (LogEntry[] memory page) {
        uint256[] storage ids = _studentEntryIds[student];
        uint256 total = ids.length;
        if (offset >= total) return new LogEntry[](0);

        uint256 remaining = total - offset;
        uint256 count = limit < remaining ? limit : remaining;

        page = new LogEntry[](count);
        for (uint256 i = 0; i < count; i++) {
            page[i] = _entries[ids[offset + i]];
        }
    }

    function _load(uint256 entryId) private view returns (LogEntry storage e) {
        e = _entries[entryId];
        if (e.student == address(0)) revert EntryNotFound(entryId);
    }

    function _requireNotDeleted(LogEntry storage e) private view {
        if (e.isDeleted) revert EntryDeleted(e.id);
    }

    function _requirePending(LogEntry storage e) private view {
        if (e.status != Status.Pending) revert EntryNotPending(e.id, e.status);
    }

    function _validateContent(bytes32 notesHash, uint64 sessionDate) private view {
        if (notesHash == bytes32(0)) revert InvalidHash();
        if (sessionDate == 0 || sessionDate > block.timestamp + TZ_SKEW) revert InvalidSessionDate();
    }
}