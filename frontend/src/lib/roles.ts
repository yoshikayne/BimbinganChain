import { keccak256, toBytes } from "viem";

// Role ids match BimbinganAccess.sol. "ADMIN" is OpenZeppelin's DEFAULT_ADMIN_ROLE (0x00..00).
export const ROLE_IDS = {
  ADMIN: `0x${"0".repeat(64)}` as `0x${string}`,
  SUPERVISOR: keccak256(toBytes("SUPERVISOR_ROLE")),
  STUDENT: keccak256(toBytes("STUDENT_ROLE")),
  VIEWER: keccak256(toBytes("VIEWER_ROLE")),
} as const;

export type RoleName = keyof typeof ROLE_IDS;
export const ROLE_NAMES = Object.keys(ROLE_IDS) as RoleName[];

export const ROLE_LABELS: Record<RoleName, string> = {
  ADMIN: "Admin", SUPERVISOR: "Dosen pembimbing", STUDENT: "Mahasiswa", VIEWER: "Viewer",
};

export const ROLE_HOME: Record<RoleName, string> = {
  ADMIN: "/admin", SUPERVISOR: "/dosen", STUDENT: "/mahasiswa", VIEWER: "/viewer",
};

// Landing priority when one wallet holds several roles (team policy still to be agreed).
export const ROLE_PRIORITY: RoleName[] = ["ADMIN", "SUPERVISOR", "STUDENT", "VIEWER"];

export type RoleSet = Record<RoleName, boolean>;
export const NO_ROLES: RoleSet = { ADMIN: false, SUPERVISOR: false, STUDENT: false, VIEWER: false };

export function primaryRole(roles: RoleSet): RoleName | null {
  return ROLE_PRIORITY.find((role) => roles[role]) ?? null;
}

export const isAddressLike = (value: string): value is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(value);
