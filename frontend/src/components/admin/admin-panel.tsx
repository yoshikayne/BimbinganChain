"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useReadContract } from "wagmi";
import { sepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { useContractTx, type TxState } from "@/hooks/use-contract-tx";
import { useRolesOf } from "@/hooks/use-roles-of";
import { bimbinganAbi, bimbinganDeployment } from "@/lib/contracts";
import { ROLE_IDS, ROLE_LABELS, ROLE_NAMES, isAddressLike, type RoleName } from "@/lib/roles";

const ZERO = "0x0000000000000000000000000000000000000000";
const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const phaseText: Record<string, string> = {
  simulating: "Memeriksa transaksi…", wallet: "Menunggu persetujuan wallet…", pending: "Menunggu konfirmasi blok…", success: "Transaksi berhasil.",
};

function TxStatus({ state }: { state: TxState }) {
  if (state.phase === "idle") return null;
  const link = state.hash ? <> <a className="text-link" href={`https://sepolia.etherscan.io/tx/${state.hash}`} target="_blank" rel="noopener noreferrer">{short(state.hash)}</a></> : null;
  if (state.phase === "error") return <p className="form-error" role="alert">{state.message}{link}</p>;
  return <p className="info-note" role="status">{phaseText[state.phase]}{link}</p>;
}

function RolesOf({ address }: { address: string }) {
  const valid = isAddressLike(address);
  const { roles, loading } = useRolesOf(valid ? address : undefined);
  if (!valid) return null;
  const held = ROLE_NAMES.filter((role) => roles[role]);
  return <p className="field-help" aria-live="polite">{loading ? "Membaca role…" : held.length ? `Role saat ini: ${held.map((role) => ROLE_LABELS[role]).join(", ")}` : "Alamat ini belum memiliki role."}</p>;
}

function RoleForm({ self }: { self: string | undefined }) {
  const queryClient = useQueryClient();
  const tx = useContractTx();
  const [role, setRole] = useState<RoleName>("STUDENT");
  const [target, setTarget] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const valid = isAddressLike(target);
  const risky = role === "ADMIN";
  const submit = async (mode: "grantRole" | "revokeRole") => {
    if (!valid || tx.busy || (risky && !confirmed)) return;
    if (await tx.run(mode, [ROLE_IDS[role], target])) void queryClient.invalidateQueries();
  };
  const revokingSelf = risky && self && target.toLowerCase() === self.toLowerCase();
  return <section className="detail-panel" aria-labelledby="role-form-title">
    <h2 id="role-form-title">Beri atau cabut role</h2>
    <div className="logbook-form">
      <label className="field">Role
        <select value={role} onChange={(event) => { setRole(event.target.value as RoleName); setConfirmed(false); }} disabled={tx.busy}>
          {ROLE_NAMES.map((name) => <option key={name} value={name}>{ROLE_LABELS[name]}</option>)}
        </select>
      </label>
      <label className="field">Alamat wallet
        <input value={target} onChange={(event) => setTarget(event.target.value.trim())} placeholder="0x…" spellCheck={false} autoComplete="off" aria-invalid={target !== "" && !valid} disabled={tx.busy} />
        {target !== "" && !valid && <span className="form-error">Alamat wallet tidak valid.</span>}
        <RolesOf address={target} />
      </label>
      {risky && <label className="checkbox-field"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Saya paham: Admin dapat memberi dan mencabut semua role{revokingSelf ? ", dan mencabut role milik sendiri dapat mengunci akses admin" : ""}.</label>}
      <div className="form-actions">
        <Button type="button" onClick={() => void submit("grantRole")} disabled={!valid || tx.busy || (risky && !confirmed)}>Beri role</Button>
        <Button type="button" className="button-danger" onClick={() => void submit("revokeRole")} disabled={!valid || tx.busy || (risky && !confirmed)}>Cabut role</Button>
      </div>
      <TxStatus state={tx.state} />
    </div>
  </section>;
}

function AssignForm() {
  const queryClient = useQueryClient();
  const tx = useContractTx();
  const [student, setStudent] = useState("");
  const [supervisor, setSupervisor] = useState("");
  const studentOk = isAddressLike(student);
  const supervisorOk = isAddressLike(supervisor);
  const studentRoles = useRolesOf(studentOk ? student : undefined);
  const supervisorRoles = useRolesOf(supervisorOk ? supervisor : undefined);
  const current = useReadContract({ address: bimbinganDeployment.address, abi: bimbinganAbi, functionName: "supervisorOf", args: [student as `0x${string}`], chainId: sepolia.id, query: { enabled: studentOk } });
  const currentSupervisor = typeof current.data === "string" && current.data !== ZERO ? current.data : null;
  const ready = studentOk && supervisorOk && studentRoles.roles.STUDENT && supervisorRoles.roles.SUPERVISOR;
  const submit = async () => {
    if (!ready || tx.busy) return;
    if (await tx.run("assignSupervisor", [student, supervisor])) void queryClient.invalidateQueries();
  };
  return <section className="detail-panel" aria-labelledby="assign-form-title">
    <h2 id="assign-form-title">Hubungkan mahasiswa ke dosen</h2>
    <p className="field-help">Mahasiswa harus punya role Mahasiswa dan dosen harus punya role Dosen pembimbing. Daftar mahasiswa di dashboard dosen mengikuti penugasan ini.</p>
    <div className="logbook-form">
      <label className="field">Alamat mahasiswa
        <input value={student} onChange={(event) => setStudent(event.target.value.trim())} placeholder="0x…" spellCheck={false} autoComplete="off" aria-invalid={student !== "" && !studentOk} disabled={tx.busy} />
        {studentOk && !studentRoles.loading && !studentRoles.roles.STUDENT && <span className="form-error">Alamat ini belum memiliki role Mahasiswa.</span>}
        {studentOk && currentSupervisor && <span className="field-help">Dosen saat ini: {short(currentSupervisor)} (akan diganti).</span>}
      </label>
      <label className="field">Alamat dosen pembimbing
        <input value={supervisor} onChange={(event) => setSupervisor(event.target.value.trim())} placeholder="0x…" spellCheck={false} autoComplete="off" aria-invalid={supervisor !== "" && !supervisorOk} disabled={tx.busy} />
        {supervisorOk && !supervisorRoles.loading && !supervisorRoles.roles.SUPERVISOR && <span className="form-error">Alamat ini belum memiliki role Dosen pembimbing.</span>}
      </label>
      <div className="form-actions"><Button type="button" onClick={() => void submit()} disabled={!ready || tx.busy}>Hubungkan</Button></div>
      <TxStatus state={tx.state} />
    </div>
  </section>;
}

export function AdminPanel({ account }: { account?: string }) {
  return <>
    <div className="page-heading"><p className="eyebrow">PANEL ADMIN</p><h1>Kelola role dan penugasan.</h1><p className="lead">Semua perubahan dikirim sebagai transaksi on-chain dan hanya berhasil jika wallet ini memiliki role Admin pada kontrak.</p></div>
    <div className="admin-grid"><RoleForm self={account} /><AssignForm /></div>
  </>;
}
