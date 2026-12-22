import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Lock, Search } from 'lucide-react';
import {
  formatIndonesianDateTime,
  type ElectionRecord,
  type StudentRecord,
  type VoterStatusRecord,
} from '../types/evoting';
import { MetricTile, SectionHeader, ToastBanner } from '../components/ui/Primitives';

interface MonitoringPageProps {
  elections: ElectionRecord[];
  activeElection: ElectionRecord | null;
  onSelectElection: (id: string) => void;
  students: StudentRecord[];
  voterStatuses: VoterStatusRecord[];
}

export function MonitoringPage({
  elections,
  activeElection,
  onSelectElection,
  students,
  voterStatuses,
}: MonitoringPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUDAH' | 'BELUM'>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');

  const eligibleStudents = useMemo(() => {
    if (!activeElection) return [];
    return students.filter(
      (s) =>
        s.statusAkun === 'aktif' &&
        (activeElection.pesertaBerhak === 'semua_aktif' ||
          activeElection.kelasDiikutsertakan.includes(s.kelas))
    );
  }, [students, activeElection]);

  const statusMap = useMemo(() => {
    const map = new Map<string, VoterStatusRecord>();
    voterStatuses.forEach((vs) => map.set(vs.studentId, vs));
    return map;
  }, [voterStatuses]);

  const totalEligible = eligibleStudents.length;
  const totalVoted = eligibleStudents.filter((s) => statusMap.has(s.id)).length;
  const totalNotVoted = Math.max(0, totalEligible - totalVoted);
  const pct = totalEligible > 0 ? ((totalVoted / totalEligible) * 100).toFixed(1) : '0.0';

  const classes = useMemo(
    () => Array.from(new Set(eligibleStudents.map((s) => s.kelas))).sort(),
    [eligibleStudents]
  );

  const classStats = useMemo(() => {
    const map = new Map<string, { kelas: string; total: number; voted: number }>();
    eligibleStudents.forEach((s) => {
      const row = map.get(s.kelas) || { kelas: s.kelas, total: 0, voted: 0 };
      row.total += 1;
      if (statusMap.has(s.id)) row.voted += 1;
      map.set(s.kelas, row);
    });
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        belum: r.total - r.voted,
        persen: r.total > 0 ? Number(((r.voted / r.total) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => a.kelas.localeCompare(b.kelas));
  }, [eligibleStudents, statusMap]);

  const levelStats = useMemo(() => {
    return (['X', 'XI', 'XII'] as const).map((t) => {
      const rows = eligibleStudents.filter((s) => s.tingkat === t);
      const voted = rows.filter((s) => statusMap.has(s.id)).length;
      return {
        tingkat: `Tingkat ${t}`,
        total: rows.length,
        voted,
        persen: rows.length > 0 ? ((voted / rows.length) * 100).toFixed(1) : '0.0',
      };
    });
  }, [eligibleStudents, statusMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligibleStudents.filter((s) => {
      const voted = statusMap.has(s.id);
      if (statusFilter === 'SUDAH' && !voted) return false;
      if (statusFilter === 'BELUM' && voted) return false;
      if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
      if (
        q &&
        !s.namaLengkap.toLowerCase().includes(q) &&
        !s.nis.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [eligibleStudents, statusMap, statusFilter, classFilter, search]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Monitoring Partisipasi Pemilih"
        description="Pantau kehadiran pemilih berdasarkan kelas dan tingkat tanpa mengungkap pilihan kandidat."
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

      <ToastBanner
        tone="info"
        message="Demi menjaga asas rahasia, halaman monitoring hanya menampilkan status apakah siswa sudah memilih atau belum. Tidak ada data pilihan kandidat yang tersedia di sini."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Pemilih Memenuhi Syarat" value={totalEligible} accent="navy" />
        <MetricTile label="Sudah Memilih" value={totalVoted} accent="emerald" />
        <MetricTile label="Belum Memilih" value={totalNotVoted} accent="gold" />
        <MetricTile label="Persentase Partisipasi" value={`${pct}%`} accent="teal" />
      </div>

      {/* Ringkasan Tingkat */}
      <div className="grid md:grid-cols-3 gap-4">
        {levelStats.map((l) => (
          <div key={l.tingkat} className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[#003366]">{l.tingkat}</p>
              <span className="text-sm font-bold text-[#0B7C82] tabular-nums">{l.persen}%</span>
            </div>
            <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#003366] rounded-full"
                style={{ width: `${Number(l.persen)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-[#5A6C80] tabular-nums">
              {l.voted} sudah memilih dari {l.total} siswa
            </p>
          </div>
        ))}
      </div>

      {/* Grafik Partisipasi per Kelas */}
      {classStats.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#003366] mb-4">
            Partisipasi Berdasarkan Kelas
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="kelas" tick={{ fontSize: 11, fill: '#5A6C80' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5A6C80' }} />
                <Tooltip />
                <Bar dataKey="voted" name="Sudah Memilih" fill="#0B7C82" radius={[4, 4, 0, 0]} />
                <Bar dataKey="belum" name="Belum Memilih" fill="#E5C168" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filter & Tabel Kehadiran */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa atau NIS..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs">
              {(
                [
                  ['ALL', 'Semua'],
                  ['SUDAH', 'Sudah Memilih'],
                  ['BELUM', 'Belum Memilih'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-white text-[#003366] shadow-xs'
                      : 'text-slate-600 hover:text-[#003366]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kelas</option>
              {classes.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-[#5A6C80]">
              <tr>
                <th className="px-4 py-3">NIS</th>
                <th className="px-4 py-3">Nama Siswa</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3">Status Hak Pilih</th>
                <th className="px-4 py-3">Waktu Memilih</th>
                <th className="px-4 py-3">Kerahasiaan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => {
                const st = statusMap.get(s.id);
                return (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">{s.nis}</td>
                    <td className="px-4 py-3 font-medium text-[#0F243C]">{s.namaLengkap}</td>
                    <td className="px-4 py-3 text-slate-700">{s.kelas}</td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {st ? (
                        <span className="text-emerald-700">Sudah Memilih</span>
                      ) : (
                        <span className="text-[#B27B12]">Belum Memilih</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 tabular-nums">
                      {st ? formatIndonesianDateTime(st.votedAt) : '-'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 text-[#0B7C82]" />
                        Terlindungi
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Tidak ada data pemilih sesuai filter yang dipilih.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
