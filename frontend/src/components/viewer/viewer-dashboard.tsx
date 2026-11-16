"use client";
import { useReadContract, useReadContracts } from "wagmi";
import { sepolia } from "wagmi/chains";
import { EmptyState } from "@/components/ui/empty-state";
import { bimbinganAbi, bimbinganDeployment } from "@/lib/contracts";

const PAGE = 20;
const STATUS = ["Menunggu review", "Disetujui", "Perlu revisi"] as const;
const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const day = (seconds: bigint) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(Number(seconds) * 1000));

interface EntryView { id: bigint; student: string; status: number; notesHash: string; sessionDate: bigint; isDeleted: boolean }

/** Read-only: on-chain state only. Off-chain note text is not shown to Viewer (access policy still open). */
export function ViewerDashboard() {
  const count = useReadContract({ address: bimbinganDeployment.address, abi: bimbinganAbi, functionName: "entryCount", chainId: sepolia.id });
  const total = typeof count.data === "bigint" ? count.data : 0n;
  const ids: bigint[] = [];
  for (let id = total; id >= 1n && ids.length < PAGE; id -= 1n) ids.push(id);
  const entries = useReadContracts({
    contracts: ids.map((id) => ({ address: bimbinganDeployment.address, abi: bimbinganAbi, functionName: "getEntry", args: [id], chainId: sepolia.id })),
    query: { enabled: ids.length > 0 },
  });
  const rows = (entries.data ?? []).map((item) => item.status === "success" ? item.result as unknown as EntryView : null).filter((row): row is EntryView => row !== null);
  const active = rows.filter((row) => !row.isDeleted);
  return <>
    <div className="page-heading"><p className="eyebrow">VIEWER · HANYA BACA</p><h1>Ringkasan logbook on-chain.</h1><p className="lead">Data diambil langsung dari kontrak Sepolia. Tidak ada aksi ubah pada halaman ini.</p></div>
    <div className="summary-grid">
      <div className="summary-item"><span>Total logbook (on-chain)</span><strong>{count.isLoading ? "…" : total.toString()}</strong></div>
      <div className="summary-item"><span>Menunggu review ({PAGE} terbaru)</span><strong>{active.filter((row) => row.status === 0).length}</strong></div>
      <div className="summary-item"><span>Disetujui ({PAGE} terbaru)</span><strong>{active.filter((row) => row.status === 1).length}</strong></div>
      <div className="summary-item"><span>Perlu revisi ({PAGE} terbaru)</span><strong>{active.filter((row) => row.status === 2).length}</strong></div>
    </div>
    <section aria-labelledby="viewer-list"><div className="section-heading"><h2 id="viewer-list">Logbook terbaru</h2><span>{rows.length} ditampilkan</span></div>
      {count.error || entries.error ? <EmptyState title="Gagal membaca kontrak" description="Periksa RPC Sepolia lalu muat ulang halaman." /> :
        rows.length === 0 ? <EmptyState title={count.isLoading || entries.isLoading ? "Memuat…" : "Belum ada logbook"} description="Logbook akan muncul setelah mahasiswa membuat catatan." /> :
        <div className="table-scroll"><table><thead><tr><th>ID</th><th>Mahasiswa</th><th>Status</th><th>Tanggal sesi</th><th>Hash catatan</th></tr></thead><tbody>
          {rows.map((row) => <tr key={row.id.toString()}><td>#{row.id.toString()}</td><td className="wallet-address">{short(row.student)}</td>
            <td>{row.isDeleted ? <span className="status status-deleted">Dihapus</span> : <span className={`status status-${["pending", "approved", "rejected"][row.status]}`}>{STATUS[row.status]}</span>}</td>
            <td>{day(row.sessionDate)}</td><td className="wallet-address">{short(row.notesHash)}</td></tr>)}
        </tbody></table></div>}
    </section>
  </>;
}
