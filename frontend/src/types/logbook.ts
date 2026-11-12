export type LogbookStatus = "Pending" | "Approved" | "Rejected";

export interface SupervisorLogbook extends StudentLogbook {
  studentAddress: `0x${string}`;
  reviewer: `0x${string}` | null;
  reviewedAt: string | null;
}

export interface StudentLogbook extends LogbookPreview {
  notes: string;
  feedback: string | null;
  history: { notes: string; feedback: string | null; status: LogbookStatus }[];
}

export interface LogbookPreview {
  id: string;
  title: string;
  sessionDate: string;
  status: LogbookStatus;
  isDeleted: boolean;
}

export interface StudentPreview {
  address: `0x${string}`;
  name: string | null;
  studentNumber: string | null;
  thesisTitle: string | null;
}
