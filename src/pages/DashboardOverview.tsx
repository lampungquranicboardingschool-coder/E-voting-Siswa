import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarClock, Database, Lock, Megaphone } from 'lucide-react';
import { seedInitialDemoData } from '../lib/services';
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  formatIndonesianDateTime,
  formatScheduleLabel,
  UserRole,
  type AnnouncementRecord,
  type CandidateRecord,
  type ElectionRecord,
  type StudentRecord,
  type UserProfile,
  type VoterStatusRecord,
} from '../types/evoting';
import {
  MetricTile,
  SectionHeader,
  StatusText,
  ToastBanner,
} from '../components/ui/Primitives';

interface DashboardOverviewProps {
  profile: UserProfile;
  elections: ElectionRecord[];
  activeElection: ElectionRecord | null;
  onSelectElection: (id: string) => void;
  students: StudentRecord[];
  candidates: CandidateRecord[];
  voterStatuses: VoterStatusRecord[];
  announcements: AnnouncementRecord[];
  onRefresh: () => Promise<void>;
}

const COLORS = ['#003366', '#C99020', '#0B7C82', '#CBD5E1'];

export function DashboardOverview({
  profile,
  elections,
  activeElection,
  onSelectElection,
  students,
  candidates,
  voterStatuses,
  announcements,
  onRefresh,
}: DashboardOverviewProps) {
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const eligibleStudents = useMemo(() => {
    if (!activeElection) return students.filter((s) => s.statusAkun === 'aktif');
    return students.filter(
      (s) =>
        s.statusAkun === 'aktif' &&
        (activeElection.pesertaBerhak === 'semua_aktif' ||
          activeElection.kelasDiikutsertakan.includes(s.kelas))
    );
  }, [students, activeElection]);

  const electionCandidates = useMemo(
    () =>
      candidates.filter(
        (c) => c.electionId === activeElection?.id && c.status === 'aktif'
      ),
    [candidates, activeElection]
  );

  const votedIds = useMemo(
    () => new Set(voterStatuses.filter((v) => v.hasVoted).map((v) => v.studentId)),
    [voterStatuses]
  );

  const totalRegistered = eligibleStudents.length;
  const totalVoted = voterStatuses.filter((v) => v.hasVoted).length;
  const notVoted = Math.max(0, totalRegistered - totalVoted);
  const participationPct =
    totalRegistered > 0 ? ((totalVoted / totalRegistered) * 100).toFixed(1) : '0.0';

  const pieData = [
    { name: 'Sudah Memilih', value: totalVoted },
    { name: 'Belum Memilih', value: notVoted },
  ];

  const classData = useMemo(() => {
    const map = new Map<string, { kelas: string; sudah: number; belum: number }>();
    eligibleStudents.forEach((s) => {
      const entry = map.get(s.kelas) || { kelas: s.kelas, sudah: 0, belum: 0 };
      if (votedIds.has(s.id)) entry.sudah += 1;
      else entry.belum += 1;
      map.set(s.kelas, entry);
    });
    return Array.from(map.values()).sort((a, b) => a.kelas.localeCompare(b.kelas));
  }, [eligibleStudents, votedIds]);

  const levelData = useMemo(() => {
    const map = new Map<string, { tingkat: string; total: number; sudah: number }>();
    (['X', 'XI', 'XII'] as const).forEach((t) =>
      map.set(t, { tingkat: `Kelas ${t}`, total: 0, sudah: 0 })
    );
    eligibleStudents.forEach((s) => {
      const entry = map.get(s.tingkat)!;
      entry.total += 1;
      if (votedIds.has(s.id)) entry.sudah += 1;
    });
    return Array.from(map.values()).map((row) => ({
      tingkat: row.tingkat,
      persen: row.total > 0 ? Number(((row.sudah / row.total) * 100).toFixed(1)) : 0,
      sudah: row.sudah,
      total: row.total,
    }));
  }, [eligibleStudents, votedIds]);

  const timelineData = useMemo(() => {
    const sorted = voterStatuses
      .filter((v) => v.votedAt && typeof v.votedAt.toDate === 'function')
      .map((v) => v.votedAt!.toDate())
      .sort((a, b) => a.getTime() - b.getTime());

    const bucket = new Map<string, number>();
    let cumulative = 0;
    sorted.forEach((dt) => {
      cumulative += 1;
      const label = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      bucket.set(label, cumulative);
    });
    return Array.from(bucket.entries()).map(([waktu, total]) => ({ waktu, total }));
  }, [voterStatuses]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setToast(null);
    try {
      await seedInitialDemoData(profile);
      await onRefresh();
      setToast({
        tone: 'success',
        message: 'Data dummy awal berhasil dibuat (1 pemilihan OSIS, 3 kandidat, 4 siswa contoh, 1 pengumuman, dan pengaturan sekolah).',
      });
    } catch (error) {
      setToast({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Gagal memuat data awal.',
      });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Dashboard Statistik Pemilihan"
        description="Statistik partisipasi pemilih secara real-time tanpa menampilkan pilihan kandidat individu."
        actions={
          <>
            {elections.length > 0 && (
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
            )}
            {profile.role === UserRole.SUPER_ADMIN && elections.length === 0 && (
              <button
                type="button"
                onClick={() => void handleSeedDemo()}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#C99020] text-white rounded-lg hover:bg-[#B27B12] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Database className="w-4 h-4" />
                {seeding ? 'Memuat...' : 'Muat Data Contoh (Dummy)'}
              </button>
            )}
          </>
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      {/* Ringkasan Jadwal & Status */}
      {activeElection && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CalendarClock className="w-5 h-5 text-[#0B7C82] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#003366] truncate">
                {activeElection.namaKegiatan}
              </p>
              <p className="text-xs text-[#5A6C80]">{formatScheduleLabel(activeElection)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0">
            <StatusText status={activeElection.status} />
            <span aria-hidden="true" className="text-slate-300">|</span>
            <span className="inline-flex items-center gap-1 text-[#5A6C80]">
              <Lock className="w-3.5 h-3.5 text-[#0B7C82]" />
              Pilihan rahasia
            </span>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricTile
          label="Total Pemilih Terdaftar"
          value={totalRegistered}
          sublabel="Siswa aktif memenuhi syarat"
          accent="navy"
        />
        <MetricTile
          label="Total Kandidat"
          value={electionCandidates.length}
          sublabel="Kandidat berstatus aktif"
          accent="teal"
        />
        <MetricTile
          label="Suara Sudah Masuk"
          value={totalVoted}
          sublabel="Tercatat tanpa identitas"
          accent="emerald"
        />
        <MetricTile
          label="Belum Memilih"
          value={notVoted}
          sublabel="Menunggu penggunaan hak pilih"
          accent="gold"
        />
        <MetricTile
          label="Partisipasi Pemilih"
          value={`${participationPct}%`}
          sublabel={activeElection ? 'Progres pemilihan aktif' : 'Belum ada pemilihan'}
          accent="navy"
        />
      </div>

      {/* Grafik Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Grafik 1: Partisipasi Pemilih (Pie) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#003366]">Partisipasi Pemilih</h3>
          <p className="text-xs text-[#5A6C80] mt-0.5 mb-4">
            Perbandingan siswa yang sudah dan belum menggunakan hak pilih
          </p>
          <div className="h-64">
            {totalRegistered === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Belum ada data pemilih terdaftar
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={COLORS[idx]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="flex justify-center gap-6 text-xs text-slate-600 mt-1">
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-[#003366]" />
              Sudah Memilih ({totalVoted})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-[#C99020]" />
              Belum Memilih ({notVoted})
            </span>
          </div>
        </div>

        {/* Grafik 2: Partisipasi per Tingkat (%) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#003366]">Persentase Partisipasi per Tingkat</h3>
          <p className="text-xs text-[#5A6C80] mt-0.5 mb-4">
            Tingkat kehadiran pemilih kelas X, XI, dan XII (%)
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={levelData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="tingkat" tick={{ fontSize: 12, fill: '#5A6C80' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#5A6C80' }} unit="%" />
                <Tooltip formatter={(val: unknown) => [`${val}%`, 'Partisipasi']} />
                <Bar dataKey="persen" fill="#0B7C82" radius={[6, 6, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Grafik 3: Pemilih berdasarkan Kelas */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#003366]">Jumlah Pemilih per Kelas</h3>
          <p className="text-xs text-[#5A6C80] mt-0.5 mb-4">
            Sebaran sudah memilih vs belum memilih di tiap rombel
          </p>
          <div className="h-64">
            {classData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Belum ada data kelas
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="kelas" tick={{ fontSize: 11, fill: '#5A6C80' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5A6C80' }} />
                  <Tooltip />
                  <Bar dataKey="sudah" name="Sudah Memilih" stackId="a" fill="#003366" />
                  <Bar dataKey="belum" name="Belum Memilih" stackId="a" fill="#E5C168" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Grafik 4: Perkembangan Suara Masuk */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#003366]">Perkembangan Jumlah Suara Masuk</h3>
          <p className="text-xs text-[#5A6C80] mt-0.5 mb-4">
            Akumulasi waktu masuknya surat suara secara anonim
          </p>
          <div className="h-64">
            {timelineData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Belum ada suara masuk pada kegiatan ini
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="waktu" tick={{ fontSize: 11, fill: '#5A6C80' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5A6C80' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="Total Suara Masuk"
                    stroke="#003366"
                    strokeWidth={2}
                    fill="#003366"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Pengumuman Terbaru */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Megaphone className="w-4 h-4 text-[#C99020]" />
          <h3 className="text-sm font-bold text-[#003366]">Pengumuman Internal Terbaru</h3>
        </div>
        {announcements.length === 0 ? (
          <p className="text-xs text-slate-500">Belum ada pengumuman yang dipublikasikan.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {announcements.slice(0, 4).map((a) => (
              <div key={a.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6C80]">
                  <span className="font-semibold text-[#0B7C82]">
                    {ANNOUNCEMENT_CATEGORY_LABELS[a.kategori]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatIndonesianDateTime(a.createdAt)}</span>
                </div>
                <p className="text-sm font-semibold text-[#0F243C] mt-0.5">{a.judul}</p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{a.isi}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
