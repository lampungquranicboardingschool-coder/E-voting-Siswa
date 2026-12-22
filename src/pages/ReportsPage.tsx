import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  exportBeritaAcaraPDF,
  exportElectionReportExcel,
  exportStudentsExcel,
} from '../lib/exports';
import {
  ElectionStatus,
  formatScheduleLabel,
  type CandidateRecord,
  type ElectionRecord,
  type ElectionResultRecord,
  type SchoolSettingsRecord,
  type StudentRecord,
  type VoterStatusRecord,
} from '../types/evoting';
import {
  EmptyState,
  SchoolLogo,
  SectionHeader,
  ToastBanner,
} from '../components/ui/Primitives';

interface ReportsPageProps {
  elections: ElectionRecord[];
  activeElection: ElectionRecord | null;
  onSelectElection: (id: string) => void;
  candidates: CandidateRecord[];
  students: StudentRecord[];
  voterStatuses: VoterStatusRecord[];
  settings: SchoolSettingsRecord | null;
}

export function ReportsPage({
  elections,
  activeElection,
  onSelectElection,
  candidates,
  students,
  voterStatuses,
  settings,
}: ReportsPageProps) {
  const [result, setResult] = useState<ElectionResultRecord | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    if (!activeElection) {
      setResult(null);
      return;
    }
    let cancelled = false;
    getDoc(doc(db, 'election_results', activeElection.id))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setResult({ id: snap.id, ...(snap.data() as Omit<ElectionResultRecord, 'id'>) });
        } else {
          setResult(null);
        }
      })
      .catch(() => {
        if (!cancelled) setResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeElection]);

  const eligibleStudents = useMemo(() => {
    if (!activeElection) return [];
    return students.filter(
      (s) =>
        s.statusAkun === 'aktif' &&
        (activeElection.pesertaBerhak === 'semua_aktif' ||
          activeElection.kelasDiikutsertakan.includes(s.kelas))
    );
  }, [students, activeElection]);

  const votedIds = useMemo(
    () => new Set(voterStatuses.filter((v) => v.hasVoted).map((v) => v.studentId)),
    [voterStatuses]
  );

  const classStats = useMemo(() => {
    const map = new Map<string, { kelas: string; total: number; voted: number }>();
    eligibleStudents.forEach((s) => {
      const row = map.get(s.kelas) || { kelas: s.kelas, total: 0, voted: 0 };
      row.total += 1;
      if (votedIds.has(s.id)) row.voted += 1;
      map.set(s.kelas, row);
    });
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        percent: r.total > 0 ? (r.voted / r.total) * 100 : 0,
      }))
      .sort((a, b) => a.kelas.localeCompare(b.kelas));
  }, [eligibleStudents, votedIds]);

  const electionCandidates = useMemo(
    () =>
      candidates
        .filter((c) => c.electionId === activeElection?.id)
        .sort((a, b) => {
          const va = result?.candidateTotals[a.id] || 0;
          const vb = result?.candidateTotals[b.id] || 0;
          return vb - va || a.nomorUrut - b.nomorUrut;
        }),
    [candidates, activeElection, result]
  );

  const handleExportPDF = () => {
    if (!activeElection || !result) {
      setToast({
        tone: 'error',
        message: 'Hasil resmi belum dihitung. Tutup pemilihan lalu lakukan verifikasi pada menu Hasil Pemilihan.',
      });
      return;
    }
    exportBeritaAcaraPDF({
      election: activeElection,
      candidates: electionCandidates,
      result,
      settings,
      classStats,
    });
  };

  const handleExportExcel = () => {
    if (!activeElection || !result) {
      setToast({
        tone: 'error',
        message: 'Hasil resmi belum tersedia untuk diekspor.',
      });
      return;
    }
    exportElectionReportExcel({
      election: activeElection,
      candidates: electionCandidates,
      result,
      classStats,
    });
  };

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <SectionHeader
          title="Laporan & Berita Acara Resmi"
          description="Ekspor rekapitulasi PDF, Excel, daftar pemilih, serta cetak Berita Acara hasil pemilihan."
          actions={
            elections.length > 0 ? (
              <select
                value={activeElection?.id || ''}
                onChange={(e) => onSelectElection(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white max-w-xs truncate"
              >
                {elections.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.namaKegiatan}
                  </option>
                ))}
              </select>
            ) : undefined
          }
        />

        {toast && (
          <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
        )}

        {/* Tombol Ekspor */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={handleExportPDF}
            className="bg-white border border-slate-200 hover:border-[#003366]/50 rounded-xl p-5 text-left transition-colors cursor-pointer"
          >
            <FileText className="w-6 h-6 text-[#003366] mb-3" />
            <p className="text-sm font-bold text-[#003366]">Ekspor Berita Acara PDF</p>
            <p className="text-xs text-[#5A6C80] mt-1">
              Dokumen A4 lengkap dengan kolom tanda tangan saksi.
            </p>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="bg-white border border-slate-200 hover:border-[#0B7C82]/50 rounded-xl p-5 text-left transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-6 h-6 text-[#0B7C82] mb-3" />
            <p className="text-sm font-bold text-[#003366]">Ekspor Rekapitulasi Excel</p>
            <p className="text-xs text-[#5A6C80] mt-1">
              Ringkasan, perolehan kandidat, dan partisipasi per kelas.
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              exportStudentsExcel(
                eligibleStudents,
                votedIds,
                `daftar-pemilih-${activeElection?.id || 'lqbs'}.xlsx`
              )
            }
            className="bg-white border border-slate-200 hover:border-[#C99020]/60 rounded-xl p-5 text-left transition-colors cursor-pointer"
          >
            <Download className="w-6 h-6 text-[#C99020] mb-3" />
            <p className="text-sm font-bold text-[#003366]">Daftar Pemilih Terdaftar</p>
            <p className="text-xs text-[#5A6C80] mt-1">
              Data pemilih beserta status hadir (tanpa pilihan).
            </p>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="bg-[#003366] text-white rounded-xl p-5 text-left hover:bg-[#002347] transition-colors cursor-pointer"
          >
            <Printer className="w-6 h-6 text-[#E5C168] mb-3" />
            <p className="text-sm font-bold">Cetak Berita Acara</p>
            <p className="text-xs text-slate-200 mt-1">
              Cetak langsung tampilan dokumen resmi di bawah ini.
            </p>
          </button>
        </div>
      </div>

      {/* Dokumen Pratinjau Berita Acara (ikut tercetak saat Print) */}
      {!activeElection ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title="Pilih Kegiatan Pemilihan"
          description="Pratinjau berita acara akan muncul sesuai kegiatan pemilihan yang dipilih."
        />
      ) : !result ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center no-print">
          <p className="text-sm font-semibold text-[#003366]">
            {activeElection.status === ElectionStatus.DITUTUP
              ? 'Pemilihan sudah ditutup. Lakukan verifikasi di menu Hasil Pemilihan untuk menghasilkan Berita Acara.'
              : 'Berita acara resmi akan tersedia setelah pemungutan suara ditutup dan diverifikasi.'}
          </p>
        </div>
      ) : (
        <div className="print-card bg-white border border-slate-200 rounded-xl p-8 sm:p-12 max-w-4xl mx-auto">
          {/* Kop */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b-2 border-[#003366]">
            <SchoolLogo className="w-16 h-16" />
            <div className="text-center flex-1">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#003366] uppercase tracking-tight">
                {settings?.namaSekolah || "SMK IT Lampung Qur'anic Bilingual School"}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {settings?.alamat || 'Bandar Lampung, Lampung'}
              </p>
              <p className="text-xs text-[#0B7C82] font-semibold mt-0.5">
                Panitia E-VOTING LQBS · Tahun Ajaran {settings?.tahunAjaran || '2026/2027'}
              </p>
            </div>
            <div className="w-16 hidden sm:block" />
          </div>

          <div className="text-center my-6">
            <h3 className="text-base sm:text-lg font-bold text-[#003366] underline underline-offset-4">
              BERITA ACARA HASIL PEMILIHAN ELEKTRONIK
            </h3>
            <p className="text-xs text-slate-600 mt-2 max-w-xl mx-auto leading-relaxed">
              Berdasarkan penghitungan otomatis dari kotak suara anonim pada kegiatan{' '}
              <strong>{activeElection.namaKegiatan}</strong> ({formatScheduleLabel(activeElection)}),
              diperoleh rekapitulasi resmi sebagai berikut:
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6 text-sm">
            {[
              ['Pemilih Terdaftar', result.totalRegistered],
              ['Suara Masuk', result.totalVotes],
              ['Suara Sah', result.totalValidVotes],
              ['Suara Tidak Sah', result.totalInvalidVotes],
              ['Tidak Memilih', Math.max(0, result.totalRegistered - result.totalVotes)],
              [
                'Partisipasi',
                result.totalRegistered > 0
                  ? `${((result.totalVotes / result.totalRegistered) * 100).toFixed(2)}%`
                  : '0%',
              ],
            ].map(([label, val]) => (
              <div key={String(label)} className="border border-slate-200 rounded-lg px-4 py-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="text-lg font-bold text-[#003366] tabular-nums">{val}</p>
              </div>
            ))}
          </div>

          <h4 className="text-sm font-bold text-[#003366] mb-2">
            Rekapitulasi Perolehan Suara Kandidat
          </h4>
          <table className="w-full text-sm border border-slate-300 mb-6">
            <thead className="bg-[#003366] text-white text-xs">
              <tr>
                <th className="px-3 py-2 text-left">No. Urut</th>
                <th className="px-3 py-2 text-left">Nama Kandidat</th>
                <th className="px-3 py-2 text-left">Kelas</th>
                <th className="px-3 py-2 text-right">Suara</th>
                <th className="px-3 py-2 text-right">Persentase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {electionCandidates.map((c) => {
                const count = result.candidateTotals[c.id] || 0;
                const pct =
                  result.totalValidVotes > 0
                    ? ((count / result.totalValidVotes) * 100).toFixed(2)
                    : '0.00';
                return (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {String(c.nomorUrut).padStart(2, '0')}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[#0F243C]">
                      {c.namaKetua}
                      {c.namaWakilKetua ? ` & ${c.namaWakilKetua}` : ''}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{c.kelas}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{count}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {classStats.length > 0 && (
            <>
              <h4 className="text-sm font-bold text-[#003366] mb-2">
                Rekapitulasi Partisipasi per Kelas
              </h4>
              <table className="w-full text-xs border border-slate-300 mb-8">
                <thead className="bg-[#F6F8FB] text-[#003366]">
                  <tr>
                    <th className="px-3 py-2 text-left border-b border-slate-300">Kelas</th>
                    <th className="px-3 py-2 text-right border-b border-slate-300">Terdaftar</th>
                    <th className="px-3 py-2 text-right border-b border-slate-300">Sudah Memilih</th>
                    <th className="px-3 py-2 text-right border-b border-slate-300">Belum Memilih</th>
                    <th className="px-3 py-2 text-right border-b border-slate-300">Partisipasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classStats.map((k) => (
                    <tr key={k.kelas}>
                      <td className="px-3 py-1.5 font-medium">{k.kelas}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{k.total}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{k.voted}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {Math.max(0, k.total - k.voted)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {k.percent.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* Tanda Tangan */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 pt-6 text-center text-xs">
            <div>
              <p className="text-slate-600">Ketua Panitia Pemilihan</p>
              <div className="h-16" />
              <p className="font-bold text-[#003366] underline underline-offset-4">
                {settings?.ketuaPanitia || '______________________'}
              </p>
            </div>
            <div>
              <p className="text-slate-600">Saksi / Pengawas Pemilihan</p>
              <div className="h-16" />
              <p className="font-bold text-[#003366] underline underline-offset-4">
                {settings?.namaPengawas || '______________________'}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-slate-600">Mengetahui, Kepala Sekolah</p>
              <div className="h-16" />
              <p className="font-bold text-[#003366] underline underline-offset-4">
                {settings?.kepalaSekolah || '______________________'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
