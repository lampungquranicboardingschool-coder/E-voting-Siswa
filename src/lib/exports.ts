import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatScheduleLabel,
  inferTingkatFromKelas,
  type CandidateRecord,
  type ElectionRecord,
  type ElectionResultRecord,
  type SchoolSettingsRecord,
  type StudentRecord,
} from '../types/evoting';

export interface ImportedStudentRow {
  nis: string;
  nisn: string;
  namaLengkap: string;
  jenisKelamin: 'L' | 'P';
  kelas: string;
  tingkat: 'X' | 'XI' | 'XII';
  tahunMasuk: string;
  username: string;
  email: string;
  statusAkun: 'aktif' | 'nonaktif';
}

export async function parseStudentsExcel(file: File): Promise<ImportedStudentRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const pick = (row: Record<string, unknown>, keys: string[]): string => {
    for (const k of keys) {
      const found = Object.keys(row).find(
        (rk) => rk.trim().toLowerCase().replace(/\s+/g, '') === k.toLowerCase().replace(/\s+/g, '')
      );
      if (found && String(row[found] ?? '').trim() !== '') {
        return String(row[found]).trim();
      }
    }
    return '';
  };

  return rows
    .map((row) => {
      const nis = pick(row, ['nis', 'nomorinduksiswa']);
      const namaLengkap = pick(row, ['namalengkap', 'nama', 'namasiswa']);
      if (!nis || !namaLengkap) return null;
      const kelas = pick(row, ['kelas', 'rombel']) || 'X RPL 1';
      const jkRaw = pick(row, ['jeniskelamin', 'jk', 'gender']).toUpperCase();
      const jenisKelamin: 'L' | 'P' = jkRaw.startsWith('P') ? 'P' : 'L';
      const statusRaw = pick(row, ['statusakun', 'status']).toLowerCase();
      const statusAkun: 'aktif' | 'nonaktif' = statusRaw === 'nonaktif' ? 'nonaktif' : 'aktif';
      const username =
        pick(row, ['username']) || namaLengkap.toLowerCase().replace(/[^a-z0-9]/g, '.').slice(0, 30);

      return {
        nis: nis.slice(0, 32),
        nisn: pick(row, ['nisn']).slice(0, 32),
        namaLengkap: namaLengkap.slice(0, 140),
        jenisKelamin,
        kelas: kelas.slice(0, 40),
        tingkat: inferTingkatFromKelas(kelas),
        tahunMasuk: (pick(row, ['tahunmasuk', 'angkatan']) || '2026').slice(0, 10),
        username: username.slice(0, 64),
        email: pick(row, ['email', 'emailgoogle']).toLowerCase().slice(0, 160),
        statusAkun,
      } satisfies ImportedStudentRow;
    })
    .filter((r): r is ImportedStudentRow => r !== null);
}

export function exportStudentsExcel(
  students: StudentRecord[],
  votedStudentIds?: Set<string>,
  filename = 'data-pemilih-lqbs.xlsx'
) {
  const data = students.map((s, idx) => ({
    No: idx + 1,
    NIS: s.nis,
    NISN: s.nisn,
    'Nama Lengkap': s.namaLengkap,
    JK: s.jenisKelamin,
    Kelas: s.kelas,
    Tingkat: s.tingkat,
    'Tahun Masuk': s.tahunMasuk,
    Username: s.username,
    Email: s.email,
    'Status Akun': s.statusAkun === 'aktif' ? 'Aktif' : 'Nonaktif',
    'Status Hak Pilih': votedStudentIds
      ? votedStudentIds.has(s.id)
        ? 'Sudah Memilih'
        : 'Belum Memilih'
      : '-',
  }));

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Pemilih');
  XLSX.writeFile(wb, filename);
}

export function exportElectionReportExcel(params: {
  election: ElectionRecord;
  candidates: CandidateRecord[];
  result: ElectionResultRecord;
  classStats: { kelas: string; total: number; voted: number; percent: number }[];
}) {
  const { election, candidates, result, classStats } = params;
  const wb = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet([
    { Uraian: 'Nama Kegiatan', Nilai: election.namaKegiatan },
    { Uraian: 'Jenis Pemilihan', Nilai: election.jenisPemilihan },
    { Uraian: 'Jadwal Pelaksanaan', Nilai: formatScheduleLabel(election) },
    { Uraian: 'Pemilih Terdaftar', Nilai: result.totalRegistered },
    { Uraian: 'Suara Masuk', Nilai: result.totalVotes },
    { Uraian: 'Suara Sah', Nilai: result.totalValidVotes },
    { Uraian: 'Suara Tidak Sah', Nilai: result.totalInvalidVotes },
    { Uraian: 'Tidak Memilih', Nilai: Math.max(0, result.totalRegistered - result.totalVotes) },
    {
      Uraian: 'Persentase Partisipasi',
      Nilai:
        result.totalRegistered > 0
          ? `${((result.totalVotes / result.totalRegistered) * 100).toFixed(2)}%`
          : '0%',
    },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan');

  const candSheet = XLSX.utils.json_to_sheet(
    [...candidates]
      .sort((a, b) => a.nomorUrut - b.nomorUrut)
      .map((c) => {
        const count = result.candidateTotals[c.id] || 0;
        const pct = result.totalValidVotes > 0 ? (count / result.totalValidVotes) * 100 : 0;
        return {
          'No. Urut': c.nomorUrut,
          'Nama Ketua': c.namaKetua,
          'Nama Wakil Ketua': c.namaWakilKetua || '-',
          Kelas: c.kelas,
          'Jumlah Suara': count,
          'Persentase (%)': Number(pct.toFixed(2)),
        };
      })
  );
  XLSX.utils.book_append_sheet(wb, candSheet, 'Perolehan Kandidat');

  const kelasSheet = XLSX.utils.json_to_sheet(
    classStats.map((k) => ({
      Kelas: k.kelas,
      'Pemilih Terdaftar': k.total,
      'Sudah Memilih': k.voted,
      'Belum Memilih': Math.max(0, k.total - k.voted),
      'Partisipasi (%)': Number(k.percent.toFixed(2)),
    }))
  );
  XLSX.utils.book_append_sheet(wb, kelasSheet, 'Partisipasi Kelas');

  XLSX.writeFile(wb, `rekap-evoting-${election.id}.xlsx`);
}

export function exportBeritaAcaraPDF(params: {
  election: ElectionRecord;
  candidates: CandidateRecord[];
  result: ElectionResultRecord;
  settings: SchoolSettingsRecord | null;
  classStats: { kelas: string; total: number; voted: number; percent: number }[];
}) {
  const { election, candidates, result, settings, classStats } = params;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const schoolName = settings?.namaSekolah || "SMK IT Lampung Qur'anic Bilingual School";
  const address = settings?.alamat || 'Bandar Lampung, Lampung';
  const tahun = settings?.tahunAjaran || '2026/2027';

  // Kop Surat
  doc.setFillColor(0, 51, 102);
  doc.rect(0, 0, 210, 6, 'F');
  doc.setFillColor(201, 144, 32);
  doc.rect(0, 6, 210, 1.5, 'F');

  doc.setTextColor(0, 51, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(schoolName.toUpperCase(), 105, 19, { align: 'center' });

  doc.setTextColor(70, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(address, 105, 25, { align: 'center' });
  doc.text(`Tahun Ajaran ${tahun} — Sistem E-VOTING LQBS`, 105, 30, { align: 'center' });

  doc.setDrawColor(0, 51, 102);
  doc.setLineWidth(0.7);
  doc.line(16, 34, 194, 34);

  // Judul Berita Acara
  doc.setTextColor(0, 51, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('BERITA ACARA HASIL PEMILIHAN ELEKTRONIK', 105, 44, { align: 'center' });

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const intro = `Pada hari ini telah dilaksanakan penghitungan dan verifikasi otomatis hasil pemungutan suara elektronik untuk kegiatan "${election.namaKegiatan}" (${election.jenisPemilihan}) yang berlangsung pada ${formatScheduleLabel(election)}.`;
  const lines = doc.splitTextToSize(intro, 178);
  doc.text(lines, 16, 53);

  const notVoted = Math.max(0, result.totalRegistered - result.totalVotes);
  const participation =
    result.totalRegistered > 0 ? ((result.totalVotes / result.totalRegistered) * 100).toFixed(2) : '0.00';

  autoTable(doc, {
    startY: 68,
    head: [['Uraian Statistik Pemungutan Suara', 'Jumlah / Nilai']],
    body: [
      ['Total Pemilih Terdaftar', String(result.totalRegistered)],
      ['Total Suara Masuk', String(result.totalVotes)],
      ['Total Suara Sah', String(result.totalValidVotes)],
      ['Total Suara Tidak Sah', String(result.totalInvalidVotes)],
      ['Tidak Menggunakan Hak Pilih', String(notVoted)],
      ['Persentase Partisipasi', `${participation}%`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [0, 51, 102], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3 },
    margin: { left: 16, right: 16 },
  });

  const sortedCandidates = [...candidates].sort((a, b) => {
    const ca = result.candidateTotals[a.id] || 0;
    const cb = result.candidateTotals[b.id] || 0;
    return cb - ca || a.nomorUrut - b.nomorUrut;
  });

  const afterStatsY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 51, 102);
  doc.text('Rekapitulasi Perolehan Suara Kandidat', 16, afterStatsY);

  autoTable(doc, {
    startY: afterStatsY + 3,
    head: [['No. Urut', 'Nama Kandidat', 'Kelas', 'Suara', 'Persentase']],
    body: sortedCandidates.map((c) => {
      const count = result.candidateTotals[c.id] || 0;
      const pct = result.totalValidVotes > 0 ? ((count / result.totalValidVotes) * 100).toFixed(2) : '0.00';
      return [
        String(c.nomorUrut).padStart(2, '0'),
        c.namaWakilKetua ? `${c.namaKetua} & ${c.namaWakilKetua}` : c.namaKetua,
        c.kelas,
        String(count),
        `${pct}%`,
      ];
    }),
    theme: 'grid',
    headStyles: { fillColor: [11, 124, 130], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3 },
    margin: { left: 16, right: 16 },
  });

  const afterCandY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  if (classStats.length > 0 && afterCandY < 215) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 51, 102);
    doc.text('Rekapitulasi Partisipasi per Kelas', 16, afterCandY);

    autoTable(doc, {
      startY: afterCandY + 3,
      head: [['Kelas', 'Terdaftar', 'Sudah Memilih', 'Belum Memilih', 'Partisipasi']],
      body: classStats.map((k) => [
        k.kelas,
        String(k.total),
        String(k.voted),
        String(Math.max(0, k.total - k.voted)),
        `${k.percent.toFixed(1)}%`,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [201, 144, 32], textColor: 255, fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 2.5 },
      margin: { left: 16, right: 16 },
    });
  }

  const signY = Math.min(252, ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY || 200) + 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);

  doc.text('Ketua Panitia Pemilihan,', 44, signY, { align: 'center' });
  doc.text('Saksi / Pengawas Pemilihan,', 166, signY, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.text(settings?.ketuaPanitia || '( ____________________ )', 44, signY + 22, { align: 'center' });
  doc.text(settings?.namaPengawas || '( ____________________ )', 166, signY + 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Dokumen ini dihasilkan otomatis dari data suara anonim E-VOTING LQBS tanpa menyimpan identitas pilihan pemilih.',
    105,
    287,
    { align: 'center' }
  );

  doc.save(`berita-acara-${election.id}.pdf`);
}
