import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Eye,
  Lock,
  ShieldCheck,
  Vote,
  AlertCircle,
  CalendarClock,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { castBallotAtomic } from '../lib/services';
import {
  ElectionStatus,
  formatIndonesianDateTime,
  formatScheduleLabel,
  isStudentEligibleForElection,
  type CandidateRecord,
  type ElectionRecord,
  type StudentRecord,
  type UserProfile,
  type VoterStatusRecord,
} from '../types/evoting';
import {
  CandidateAvatar,
  EmptyState,
  Modal,
  SchoolLogo,
  StatusText,
  ToastBanner,
} from '../components/ui/Primitives';

interface StudentVotingPageProps {
  profile: UserProfile;
  studentRecord: StudentRecord | null;
  elections: ElectionRecord[];
  activeElection: ElectionRecord | null;
  onSelectElection: (id: string) => void;
  candidates: CandidateRecord[];
  onRefresh: () => Promise<void>;
  onGoToResults: () => void;
}

export function StudentVotingPage({
  profile,
  studentRecord,
  elections,
  activeElection,
  onSelectElection,
  candidates,
  onRefresh,
  onGoToResults,
}: StudentVotingPageProps) {
  const [myStatus, setMyStatus] = useState<VoterStatusRecord | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [detailCandidate, setDetailCandidate] = useState<CandidateRecord | null>(null);
  const [confirmCandidate, setConfirmCandidate] = useState<CandidateRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justSubmittedReceipt, setJustSubmittedReceipt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const electionCandidates = useMemo(
    () =>
      candidates
        .filter((c) => c.electionId === activeElection?.id && c.status === 'aktif')
        .sort((a, b) => a.nomorUrut - b.nomorUrut),
    [candidates, activeElection]
  );

  useEffect(() => {
    setJustSubmittedReceipt(null);
    setErrorMsg(null);
    if (!activeElection || !profile.uid) {
      setMyStatus(null);
      return;
    }

    let cancelled = false;
    setLoadingStatus(true);
    const statusId = `${activeElection.id}_${profile.uid}`;
    getDoc(doc(db, 'voter_status', statusId))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setMyStatus({ id: snap.id, ...(snap.data() as Omit<VoterStatusRecord, 'id'>) });
        } else {
          setMyStatus(null);
        }
      })
      .catch(() => {
        if (!cancelled) setMyStatus(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeElection, profile.uid]);

  const eligible = isStudentEligibleForElection(studentRecord, activeElection);
  const hasVoted = Boolean(myStatus?.hasVoted || justSubmittedReceipt);
  const activeReceipt = justSubmittedReceipt || myStatus?.receiptCode || '';

  const handleConfirmVote = async () => {
    if (!activeElection || !studentRecord || !confirmCandidate) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await castBallotAtomic({
        election: activeElection,
        student: studentRecord,
        voterUid: profile.uid,
        candidateId: confirmCandidate.id,
      });
      // Segera bersihkan kandidat terpilih dari memori komponen agar tidak pernah ditampilkan ulang
      setConfirmCandidate(null);
      setJustSubmittedReceipt(res.receiptCode);
      await onRefresh();
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Gagal mengirim suara. Pastikan Anda belum memilih dan pemilihan masih berlangsung.'
      );
      setConfirmCandidate(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Salam Pembuka & Identitas Pemilih */}
      <div className="bg-islamic-grid text-white rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <SchoolLogo className="w-14 h-14 p-1 hidden sm:block" />
          <div>
            <p className="text-xs font-semibold text-[#E5C168]">
              Assalamu'alaikum warahmatullahi wabarakatuh
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              {studentRecord?.namaLengkap || profile.displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-200">
              {studentRecord
                ? `NIS ${studentRecord.nis} · Kelas ${studentRecord.kelas} · Akun ${studentRecord.statusAkun === 'aktif' ? 'Aktif' : 'Nonaktif'}`
                : `${profile.email} · Belum terhubung ke data master siswa`}
            </p>
          </div>
        </div>

        <div className="md:text-right shrink-0">
          <p className="text-xs text-slate-300">Status Hak Pilih</p>
          <p className="mt-1 text-lg font-bold text-[#E5C168]">
            {loadingStatus
              ? 'Memeriksa...'
              : hasVoted
                ? 'Sudah Digunakan'
                : eligible && activeElection?.status === ElectionStatus.BERLANGSUNG
                  ? 'Siap Memilih'
                  : 'Menunggu Verifikasi'}
          </p>
        </div>
      </div>

      {/* Pilihan Kegiatan Pemilihan */}
      {elections.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-[#5A6C80] mb-1">
              Kegiatan Pemilihan
            </label>
            <select
              value={activeElection?.id || ''}
              onChange={(e) => onSelectElection(e.target.value)}
              className="w-full sm:w-auto min-w-[260px] px-3 py-2 text-sm font-semibold text-[#003366] border border-slate-300 rounded-lg bg-white"
            >
              {elections.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.namaKegiatan}
                </option>
              ))}
            </select>
          </div>

          {activeElection && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#5A6C80]">
              <div className="flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-[#0B7C82]" />
                <span>{formatScheduleLabel(activeElection)}</span>
              </div>
              <StatusText status={activeElection.status} />
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <ToastBanner tone="error" message={errorMsg} onClose={() => setErrorMsg(null)} />
      )}

      {!activeElection ? (
        <EmptyState
          icon={<Vote className="w-6 h-6" />}
          title="Belum Ada Pemilihan Aktif"
          description="Saat ini belum ada kegiatan pemilihan yang dijadwalkan oleh panitia sekolah."
        />
      ) : !studentRecord ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <AlertCircle className="w-10 h-10 text-[#C99020] mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#003366]">
            Akun Google Anda Belum Terhubung ke Data Pemilih
          </h3>
          <p className="mt-2 text-sm text-[#5A6C80] max-w-lg mx-auto leading-relaxed">
            Pastikan email <span className="font-semibold text-[#0F243C]">{profile.email}</span>{' '}
            telah didaftarkan oleh Super Admin pada menu Data Siswa untuk memverifikasi kelayakan
            hak pilih Anda.
          </p>
        </div>
      ) : hasVoted ? (
        /* BUKTI SUARA DITERIMA — TANPA MENAMPILKAN KANDIDAT YANG DIPILIH */
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-5">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h3 className="text-2xl font-bold text-[#003366]">
            Suara Anda Berhasil Diterima
          </h3>
          <p className="mt-2 text-sm text-[#5A6C80] leading-relaxed">
            Jazakallahu khairan telah menggunakan hak pilih Anda pada{' '}
            <strong className="text-[#0F243C]">{activeElection.namaKegiatan}</strong>. Pilihan
            Anda disimpan secara anonim dan permanen serta tidak dapat diubah kembali.
          </p>

          <div className="mt-7 bg-[#F6F8FB] border border-slate-200 rounded-xl p-5 inline-block w-full max-w-sm">
            <p className="text-xs font-semibold text-[#5A6C80]">Kode Bukti Penerimaan Suara</p>
            <p className="mt-1.5 text-xl font-mono font-bold text-[#003366] tracking-wider tabular-nums">
              {activeReceipt}
            </p>
            {myStatus?.votedAt && (
              <p className="mt-2 text-xs text-slate-500">
                Diterima: {formatIndonesianDateTime(myStatus.votedAt)}
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-[#5A6C80]">
            <Lock className="w-3.5 h-3.5 text-[#0B7C82]" />
            <span>
              Bukti ini hanya menyatakan suara telah masuk, tidak memuat nama kandidat yang dipilih.
            </span>
          </div>

          {activeElection.status === ElectionStatus.DIUMUMKAN && (
            <div className="mt-6">
              <button
                type="button"
                onClick={onGoToResults}
                className="px-5 py-2.5 bg-[#003366] text-white text-sm font-semibold rounded-lg hover:bg-[#002347] cursor-pointer"
              >
                Lihat Hasil Resmi Pemilihan
              </button>
            </div>
          )}
        </div>
      ) : !eligible ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <ShieldCheck className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#003366]">
            Tidak Termasuk Daftar Pemilih Kegiatan Ini
          </h3>
          <p className="mt-2 text-sm text-[#5A6C80] max-w-lg mx-auto">
            {studentRecord.statusAkun !== 'aktif'
              ? 'Akun siswa Anda berstatus nonaktif. Silakan hubungi panitia sekolah.'
              : `Pemilihan ini dikhususkan untuk kelas: ${activeElection.kelasDiikutsertakan.join(', ')}.`}
          </p>
        </div>
      ) : activeElection.status !== ElectionStatus.BERLANGSUNG ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <CalendarClock className="w-10 h-10 text-[#0B7C82] mx-auto" />
          <h3 className="text-lg font-bold text-[#003366]">
            {activeElection.status === ElectionStatus.DIUMUMKAN
              ? 'Pemilihan Selesai & Hasil Telah Diumumkan'
              : activeElection.status === ElectionStatus.DITUTUP
                ? 'Pemungutan Suara Telah Ditutup'
                : 'Pemungutan Suara Belum Dimulai'}
          </h3>
          <p className="text-sm text-[#5A6C80] max-w-lg mx-auto">
            Jadwal pelaksanaan: {formatScheduleLabel(activeElection)}.
          </p>
          {activeElection.status === ElectionStatus.DIUMUMKAN && (
            <button
              type="button"
              onClick={onGoToResults}
              className="mt-2 px-5 py-2.5 bg-[#003366] text-white text-sm font-semibold rounded-lg hover:bg-[#002347] cursor-pointer"
            >
              Lihat Hasil Akhir Resmi
            </button>
          )}
        </div>
      ) : electionCandidates.length === 0 ? (
        <EmptyState
          icon={<Vote className="w-6 h-6" />}
          title="Belum Ada Kandidat Aktif"
          description="Panitia belum menambahkan kandidat aktif untuk kegiatan pemilihan ini."
        />
      ) : (
        /* KARTU KANDIDAT BILIK SUARA */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-[#003366]">Pilih Satu Kandidat</h3>
              <p className="text-xs text-[#5A6C80] mt-0.5">
                Baca profil, visi, dan misi dengan saksama sebelum menekan tombol Pilih Sekarang.
              </p>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#0B7C82]">
              <Lock className="w-3.5 h-3.5" />
              Suara dijamin rahasia
            </span>
          </div>

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
            {electionCandidates.map((c) => (
              <article
                key={c.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-[#003366]/40 transition-colors"
              >
                <div className="relative">
                  <CandidateAvatar
                    fotoUrl={c.fotoUrl}
                    namaKetua={c.namaKetua}
                    nomorUrut={c.nomorUrut}
                    className="w-full h-60"
                  />
                  <div className="absolute top-3 left-3 w-12 h-12 rounded-lg bg-[#003366] text-white border border-[#C99020] flex flex-col items-center justify-center leading-none">
                    <span className="text-[10px] text-[#E5C168]">No.</span>
                    <span className="text-lg font-bold font-display tabular-nums">
                      {String(c.nomorUrut).padStart(2, '0')}
                    </span>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <p className="text-xs text-[#5A6C80] font-medium">{c.kelas}</p>
                  <h4 className="mt-1 text-lg font-bold text-[#003366] leading-snug">
                    {c.namaKetua}
                    {c.namaWakilKetua ? ` & ${c.namaWakilKetua}` : ''}
                  </h4>
                  {c.motto && (
                    <p className="mt-1.5 text-xs italic text-[#A87512]">"{c.motto}"</p>
                  )}

                  <div className="mt-4 space-y-2 text-xs text-slate-600 flex-1">
                    <div>
                      <p className="font-semibold text-[#0F243C]">Visi</p>
                      <p className="line-clamp-3 mt-0.5 leading-relaxed">{c.visi}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#0F243C]">Misi</p>
                      <p className="line-clamp-3 mt-0.5 whitespace-pre-line leading-relaxed">
                        {c.misi}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDetailCandidate(c)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#F6F8FB] border border-slate-200 text-[#003366] rounded-lg hover:bg-slate-200/70 cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-4 h-4" />
                      Lihat Profil
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCandidate(c)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer whitespace-nowrap"
                    >
                      <Vote className="w-4 h-4" />
                      PILIH SEKARANG
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Modal Lihat Profil */}
      <Modal
        open={Boolean(detailCandidate)}
        title={
          detailCandidate
            ? `Profil Kandidat No. ${String(detailCandidate.nomorUrut).padStart(2, '0')}`
            : ''
        }
        onClose={() => setDetailCandidate(null)}
      >
        {detailCandidate && (
          <div className="space-y-4">
            <div className="rounded-xl overflow-hidden border border-slate-200">
              <CandidateAvatar
                fotoUrl={detailCandidate.fotoUrl}
                namaKetua={detailCandidate.namaKetua}
                nomorUrut={detailCandidate.nomorUrut}
                className="w-full h-64"
              />
            </div>
            <div>
              <p className="text-xs text-[#5A6C80]">{detailCandidate.kelas}</p>
              <h3 className="text-xl font-bold text-[#003366]">
                {detailCandidate.namaKetua}
                {detailCandidate.namaWakilKetua ? ` & ${detailCandidate.namaWakilKetua}` : ''}
              </h3>
              {detailCandidate.motto && (
                <p className="text-sm italic text-[#A87512] mt-1">"{detailCandidate.motto}"</p>
              )}
            </div>
            {detailCandidate.profilSingkat && (
              <div>
                <h4 className="text-xs font-bold text-[#003366] mb-1">Profil Singkat</h4>
                <p className="text-sm text-slate-700">{detailCandidate.profilSingkat}</p>
              </div>
            )}
            <div>
              <h4 className="text-xs font-bold text-[#003366] mb-1">Visi</h4>
              <p className="text-sm text-slate-700 leading-relaxed">{detailCandidate.visi}</p>
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#003366] mb-1">Misi</h4>
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {detailCandidate.misi}
              </p>
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#003366] mb-1">Program Kerja</h4>
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {detailCandidate.programKerja || '-'}
              </p>
            </div>
            <div className="pt-4 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDetailCandidate(null)}
                className="px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = detailCandidate;
                  setDetailCandidate(null);
                  setConfirmCandidate(chosen);
                }}
                className="px-5 py-2 text-sm font-bold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer"
              >
                PILIH SEKARANG
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Konfirmasi Pilihan */}
      <Modal
        open={Boolean(confirmCandidate)}
        title="Konfirmasi Pilihan Anda"
        onClose={() => !submitting && setConfirmCandidate(null)}
        maxWidth="max-w-lg"
      >
        {confirmCandidate && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 p-4 rounded-xl bg-[#F6F8FB] border border-slate-200">
              <div className="w-14 h-14 rounded-lg bg-[#003366] text-white border border-[#C99020] flex flex-col items-center justify-center shrink-0">
                <span className="text-[10px] text-[#E5C168]">No.</span>
                <span className="text-xl font-bold font-display tabular-nums leading-none">
                  {String(confirmCandidate.nomorUrut).padStart(2, '0')}
                </span>
              </div>
              <div>
                <p className="text-xs text-[#5A6C80]">{confirmCandidate.kelas}</p>
                <p className="text-base font-bold text-[#003366]">
                  {confirmCandidate.namaKetua}
                  {confirmCandidate.namaWakilKetua ? ` & ${confirmCandidate.namaWakilKetua}` : ''}
                </p>
              </div>
            </div>

            <ToastBanner
              tone="info"
              message="Setelah suara dikirim, pilihan Anda bersifat permanen dan tidak dapat diubah kembali. Identitas Anda tidak akan pernah dikaitkan dengan kandidat yang dipilih."
            />

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmCandidate(null)}
                className="px-4 py-2.5 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmVote()}
                className="px-5 py-2.5 text-sm font-bold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Mengirim Suara...' : 'Ya, Kirim Suara Saya'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
