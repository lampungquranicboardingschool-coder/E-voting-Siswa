import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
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
import { Award, Lock, Megaphone, RefreshCw } from 'lucide-react';
import { db } from '../lib/firebase';
import { computeAndSaveElectionResult } from '../lib/services';
import {
  ElectionStatus,
  formatIndonesianDateTime,
  UserRole,
  type CandidateRecord,
  type ElectionRecord,
  type ElectionResultRecord,
  type StudentRecord,
  type UserProfile,
} from '../types/evoting';
import {
  CandidateAvatar,
  EmptyState,
  MetricTile,
  SectionHeader,
  StatusText,
  ToastBanner,
} from '../components/ui/Primitives';

interface ResultsPageProps {
  profile: UserProfile;
  elections: ElectionRecord[];
  activeElection: ElectionRecord | null;
  onSelectElection: (id: string) => void;
  candidates: CandidateRecord[];
  students: StudentRecord[];
  onRefresh: () => Promise<void>;
}

const CHART_COLORS = ['#003366', '#0B7C82', '#C99020', '#2563EB', '#0F766E', '#9A6E14'];

export function ResultsPage({
  profile,
  elections,
  activeElection,
  onSelectElection,
  candidates,
  students,
  onRefresh,
}: ResultsPageProps) {
  const canVerify =
    profile.role === UserRole.SUPER_ADMIN || profile.role === UserRole.PENGAWAS;
  const [result, setResult] = useState<ElectionResultRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [computing, setComputing] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const electionClosed =
    activeElection?.status === ElectionStatus.DITUTUP ||
    activeElection?.status === ElectionStatus.DIUMUMKAN;
  const isPublished = activeElection?.status === ElectionStatus.DIUMUMKAN;

  const eligibleCount = useMemo(() => {
    if (!activeElection) return 0;
    return students.filter(
      (s) =>
        s.statusAkun === 'aktif' &&
        (activeElection.pesertaBerhak === 'semua_aktif' ||
          activeElection.kelasDiikutsertakan.includes(s.kelas))
    ).length;
  }, [students, activeElection]);

  useEffect(() => {
    if (!activeElection || !electionClosed) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getDoc(doc(db, 'election_results', activeElection.id))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setResult({
            id: snap.id,
            ...(snap.data() as Omit<ElectionResultRecord, 'id'>),
          });
        } else {
          setResult(null);
        }
      })
      .catch(() => {
        if (!cancelled) setResult(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeElection, electionClosed]);

  const rankedCandidates = useMemo(() => {
    if (!activeElection) return [];
    const list = candidates.filter((c) => c.electionId === activeElection.id);
    const totalValid = result?.totalValidVotes || 0;
    return list
      .map((c) => {
        const count = result?.candidateTotals[c.id] || 0;
        const pct = totalValid > 0 ? (count / totalValid) * 100 : 0;
        return { ...c, votes: count, percent: pct };
      })
      .sort((a, b) => b.votes - a.votes || a.nomorUrut - b.nomorUrut);
  }, [candidates, activeElection, result]);

  const handleCompute = async (publish: boolean) => {
    if (!activeElection) return;
    setComputing(true);
    setToast(null);
    try {
      const computed = await computeAndSaveElectionResult({
        election: activeElection,
        actor: profile,
        totalRegistered: eligibleCount || result?.totalRegistered || 0,
        publish,
      });
      setResult({
        id: activeElection.id,
        electionId: activeElection.id,
        totalRegistered: eligibleCount || result?.totalRegistered || 0,
        ...computed,
        verifiedByName: profile.displayName,
        verifiedByUid: profile.uid,
        published: publish,
      });
      setToast({
        tone: 'success',
        message: publish
          ? 'Hasil berhasil dihitung langsung dari surat suara anonim dan dipublikasikan.'
          : 'Perhitungan suara berhasil diverifikasi langsung dari koleksi surat suara anonim.',
      });
      await onRefresh();
    } catch (error) {
      setToast({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Gagal menghitung suara.',
      });
    } finally {
      setComputing(false);
    }
  };

  const chartData = rankedCandidates.map((c) => ({
    name: `No. ${String(c.nomorUrut).padStart(2, '0')}`,
    label: c.namaKetua,
    suara: c.votes,
    persen: Number(c.percent.toFixed(1)),
  }));

  const notVoted = result ? Math.max(0, result.totalRegistered - result.totalVotes) : 0;
  const participationPct =
    result && result.totalRegistered > 0
      ? ((result.totalVotes / result.totalRegistered) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Hasil Perhitungan Suara"
        description="Perolehan suara dihitung langsung dari koleksi suara anonim setelah pemungutan suara resmi ditutup."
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
            {canVerify && activeElection && electionClosed && (
              <>
                <button
                  type="button"
                  disabled={computing}
                  onClick={() => void handleCompute(Boolean(result?.published))}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-white border border-slate-300 text-[#003366] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${computing ? 'animate-spin' : ''}`} />
                  Hitung Ulang dari Database
                </button>
                {!result?.published && (
                  <button
                    type="button"
                    disabled={computing}
                    onClick={() => void handleCompute(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Megaphone className="w-4 h-4" />
                    Verifikasi &amp; Umumkan
                  </button>
                )}
              </>
            )}
          </>
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      {!activeElection ? (
        <EmptyState
          icon={<Award className="w-6 h-6" />}
          title="Belum Ada Pemilihan"
          description="Pilih atau buat kegiatan pemilihan terlebih dahulu untuk melihat hasil."
        />
      ) : !electionClosed ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Lock className="w-10 h-10 text-[#003366] mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#003366]">
            Hasil Suara Terkunci Selama Pemilihan Berlangsung
          </h3>
          <p className="mt-2 text-sm text-[#5A6C80] max-w-lg mx-auto leading-relaxed">
            Status saat ini: <StatusText status={activeElection.status} />. Untuk menjaga
            integritas dan netralitas pemungutan suara, perolehan suara kandidat hanya dapat
            dihitung dan ditampilkan setelah Super Admin menutup pemilihan secara resmi.
          </p>
        </div>
      ) : !canVerify && !isPublished ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Lock className="w-10 h-10 text-[#C99020] mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#003366]">
            Menunggu Pengumuman Resmi Panitia
          </h3>
          <p className="mt-2 text-sm text-[#5A6C80] max-w-lg mx-auto">
            Pemungutan suara telah ditutup dan sedang diverifikasi oleh Super Admin serta
            Pengawas Pemilihan sebelum diumumkan kepada seluruh warga sekolah.
          </p>
        </div>
      ) : loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Memuat hasil resmi pemilihan...
        </div>
      ) : !result ? (
        <EmptyState
          icon={<Award className="w-6 h-6" />}
          title="Hasil Belum Dihitung"
          description="Pemilihan sudah ditutup. Klik tombol 'Hitung Ulang dari Database' untuk mengagregasi suara langsung dari kotak suara anonim."
          action={
            canVerify ? (
              <button
                type="button"
                disabled={computing}
                onClick={() => void handleCompute(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Hitung &amp; Verifikasi Sekarang
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            <MetricTile label="Pemilih Terdaftar" value={result.totalRegistered} accent="navy" />
            <MetricTile label="Total Suara Masuk" value={result.totalVotes} accent="teal" />
            <MetricTile label="Suara Sah" value={result.totalValidVotes} accent="emerald" />
            <MetricTile label="Suara Tidak Sah" value={result.totalInvalidVotes} accent="gold" />
            <MetricTile label="Tidak Memilih" value={notVoted} accent="navy" />
            <MetricTile label="Partisipasi" value={`${participationPct}%`} accent="teal" />
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#003366] mb-4">
                Grafik Batang Perolehan Suara
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5A6C80' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5A6C80' }} />
                    <Tooltip formatter={(val: unknown) => [String(val), 'Jumlah Suara']} />
                    <Bar dataKey="suara" radius={[6, 6, 0, 0]} maxBarSize={64}>
                      {chartData.map((item, idx) => (
                        <Cell key={item.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#003366] mb-4">
                Diagram Lingkaran Persentase Suara
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      dataKey="suara"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={95}
                      label={({ name, percent }) =>
                        `${String(name ?? '')}: ${((percent ?? 0) * 100).toFixed(1)}%`
                      }
                    >
                      {chartData.map((item, idx) => (
                        <Cell key={item.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Kartu Peringkat Kandidat */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-[#003366]">Peringkat &amp; Perolehan Kandidat</h3>
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
              {rankedCandidates.map((c, idx) => (
                <div
                  key={c.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="relative">
                    <CandidateAvatar
                      fotoUrl={c.fotoUrl}
                      namaKetua={c.namaKetua}
                      nomorUrut={c.nomorUrut}
                      className="w-full h-44"
                    />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#003366] text-[#E5C168] text-xs font-bold border border-[#C99020]/70">
                      Peringkat {idx + 1}
                    </div>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs text-[#5A6C80]">
                        No. Urut {String(c.nomorUrut).padStart(2, '0')} · {c.kelas}
                      </p>
                      <h4 className="mt-1 text-base font-bold text-[#003366]">
                        {c.namaKetua}
                        {c.namaWakilKetua ? ` & ${c.namaWakilKetua}` : ''}
                      </h4>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <div className="flex items-end justify-between">
                        <div>
                          <p className="text-2xl font-bold text-[#003366] tabular-nums font-display">
                            {c.votes}
                          </p>
                          <p className="text-xs text-[#5A6C80]">Suara sah</p>
                        </div>
                        <p className="text-xl font-bold text-[#0B7C82] tabular-nums font-display">
                          {c.percent.toFixed(1)}%
                        </p>
                      </div>
                      <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#003366] rounded-full"
                          style={{ width: `${c.percent}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-[#5A6C80]">
            Diverifikasi oleh <strong className="text-[#0F243C]">{result.verifiedByName}</strong>
            {result.computedAt ? ` pada ${formatIndonesianDateTime(result.computedAt)}` : ''} ·
            Status: {result.published ? 'Dipublikasikan secara resmi' : 'Draft hasil terverifikasi'}.
          </p>
        </div>
      )}
    </div>
  );
}
