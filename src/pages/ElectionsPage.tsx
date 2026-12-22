import React, { useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CalendarClock,
  CheckCircle2,
  Edit2,
  Play,
  Plus,
  Square,
  Trash2,
  Megaphone,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { computeAndSaveElectionResult, logAudit } from '../lib/services';
import {
  DEFAULT_CLASSES,
  ELECTION_STATUS_LABELS,
  ElectionStatus,
  ElectionType,
  formatScheduleLabel,
  generateSafeId,
  UserRole,
  type CandidateRecord,
  type ElectionRecord,
  type StudentRecord,
  type UserProfile,
} from '../types/evoting';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusText,
  ToastBanner,
} from '../components/ui/Primitives';

interface ElectionsPageProps {
  profile: UserProfile;
  elections: ElectionRecord[];
  candidates: CandidateRecord[];
  students: StudentRecord[];
  onRefresh: () => Promise<void>;
  onSelectElection: (id: string) => void;
}

const emptyForm = {
  namaKegiatan: '',
  deskripsi: '',
  jenisPemilihan: ElectionType.OSIS,
  tanggalMulai: '2026-12-21',
  jamMulai: '07:30',
  tanggalSelesai: '2026-12-22',
  jamSelesai: '15:00',
  pesertaBerhak: 'semua_aktif' as 'semua_aktif' | 'kelas_tertentu',
  kelasDiikutsertakan: [] as string[],
};

export function ElectionsPage({
  profile,
  elections,
  candidates,
  students,
  onRefresh,
  onSelectElection,
}: ElectionsPageProps) {
  const isSuperAdmin = profile.role === UserRole.SUPER_ADMIN;
  const canCreateEdit =
    isSuperAdmin || profile.role === UserRole.PANITIA;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ElectionRecord | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ElectionRecord | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const classChoices = Array.from(
    new Set([...DEFAULT_CLASSES, ...students.map((s) => s.kelas)])
  ).sort();

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (el: ElectionRecord) => {
    setEditing(el);
    setForm({
      namaKegiatan: el.namaKegiatan,
      deskripsi: el.deskripsi,
      jenisPemilihan: el.jenisPemilihan,
      tanggalMulai: el.tanggalMulai,
      jamMulai: el.jamMulai,
      tanggalSelesai: el.tanggalSelesai,
      jamSelesai: el.jamSelesai,
      pesertaBerhak: el.pesertaBerhak,
      kelasDiikutsertakan: [...el.kelasDiikutsertakan],
    });
    setModalOpen(true);
  };

  const toggleClass = (kelas: string) => {
    setForm((prev) => ({
      ...prev,
      kelasDiikutsertakan: prev.kelasDiikutsertakan.includes(kelas)
        ? prev.kelasDiikutsertakan.filter((k) => k !== kelas)
        : [...prev.kelasDiikutsertakan, kelas].slice(0, 30),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.namaKegiatan.trim()) {
      setToast({ tone: 'error', message: 'Nama kegiatan wajib diisi.' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        namaKegiatan: form.namaKegiatan.trim().slice(0, 160),
        deskripsi: form.deskripsi.trim().slice(0, 1000),
        jenisPemilihan: form.jenisPemilihan,
        tanggalMulai: form.tanggalMulai,
        jamMulai: form.jamMulai,
        tanggalSelesai: form.tanggalSelesai,
        jamSelesai: form.jamSelesai,
        pesertaBerhak: form.pesertaBerhak,
        kelasDiikutsertakan:
          form.pesertaBerhak === 'kelas_tertentu' ? form.kelasDiikutsertakan : [],
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'elections', editing.id), payload);
        await logAudit(
          profile,
          'Perbarui Pengaturan Pemilihan',
          payload.namaKegiatan,
          `Jadwal: ${payload.tanggalMulai} ${payload.jamMulai} s/d ${payload.tanggalSelesai} ${payload.jamSelesai}.`
        );
        setToast({ tone: 'success', message: 'Pengaturan pemilihan berhasil diperbarui.' });
      } else {
        const id = generateSafeId('elc');
        await setDoc(doc(db, 'elections', id), {
          ...payload,
          status: ElectionStatus.DIJADWALKAN,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit(
          profile,
          'Buat Pemilihan Baru',
          payload.namaKegiatan,
          `Jenis ${payload.jenisPemilihan}, status awal Dijadwalkan.`
        );
        onSelectElection(id);
        setToast({ tone: 'success', message: 'Kegiatan pemilihan baru berhasil dibuat.' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(
        error,
        editing ? OperationType.UPDATE : OperationType.CREATE,
        'elections'
      );
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (el: ElectionRecord, nextStatus: ElectionStatus) => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'elections', el.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === ElectionStatus.DIUMUMKAN) {
        const eligibleCount = students.filter((s) =>
          s.statusAkun === 'aktif' &&
          (el.pesertaBerhak === 'semua_aktif' || el.kelasDiikutsertakan.includes(s.kelas))
        ).length;

        await computeAndSaveElectionResult({
          election: { ...el, status: nextStatus },
          actor: profile,
          totalRegistered: eligibleCount,
          publish: true,
        });
      } else {
        await logAudit(
          profile,
          'Ubah Status Pemilihan',
          el.namaKegiatan,
          `Status diubah dari ${ELECTION_STATUS_LABELS[el.status]} menjadi ${ELECTION_STATUS_LABELS[nextStatus]}.`
        );
      }

      setToast({
        tone: 'success',
        message: `Status "${el.namaKegiatan}" diubah menjadi ${ELECTION_STATUS_LABELS[nextStatus]}.`,
      });
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `elections/${el.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'elections', deleteTarget.id));
      await logAudit(
        profile,
        'Hapus Pemilihan',
        deleteTarget.namaKegiatan,
        'Kegiatan draft/dijadwalkan dihapus oleh Super Admin.'
      );
      setToast({ tone: 'success', message: 'Kegiatan pemilihan berhasil dihapus.' });
      setDeleteTarget(null);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `elections/${deleteTarget.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Pengaturan Kegiatan Pemilihan"
        description="Atur jadwal, peserta yang berhak, status pelaksanaan, dan publikasi hasil resmi."
        actions={
          canCreateEdit ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Buat Pemilihan Baru
            </button>
          ) : undefined
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      {elections.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="w-6 h-6" />}
          title="Belum Ada Kegiatan Pemilihan"
          description="Buat kegiatan pertama seperti Pemilihan Ketua & Wakil Ketua OSIS, Ketua Angkatan, atau Duta Sekolah."
          action={
            canCreateEdit ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Buat Pemilihan
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {elections.map((el) => {
            const candCount = candidates.filter((c) => c.electionId === el.id).length;
            const locked =
              el.status === ElectionStatus.BERLANGSUNG ||
              el.status === ElectionStatus.DITUTUP ||
              el.status === ElectionStatus.DIUMUMKAN;

            return (
              <div
                key={el.id}
                className="bg-white border border-slate-200 rounded-xl p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6C80] mb-1">
                      <span className="font-semibold text-[#0B7C82]">{el.jenisPemilihan}</span>
                      <span aria-hidden="true">·</span>
                      <StatusText status={el.status} />
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{candCount} kandidat</span>
                    </div>
                    <h3 className="text-lg font-bold text-[#003366]">{el.namaKegiatan}</h3>
                    <p className="mt-1 text-sm text-slate-600 leading-relaxed max-w-3xl">
                      {el.deskripsi || 'Tidak ada deskripsi tambahan.'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#5A6C80]">
                      <span>
                        <strong className="text-[#0F243C]">Jadwal:</strong> {formatScheduleLabel(el)}
                      </span>
                      <span>
                        <strong className="text-[#0F243C]">Peserta:</strong>{' '}
                        {el.pesertaBerhak === 'semua_aktif'
                          ? 'Seluruh siswa aktif'
                          : el.kelasDiikutsertakan.join(', ') || 'Kelas belum dipilih'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(isSuperAdmin || (!locked && canCreateEdit)) && (
                      <button
                        type="button"
                        onClick={() => openEdit(el)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 text-[#0F243C] rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    )}

                    {isSuperAdmin &&
                      (el.status === ElectionStatus.DRAFT ||
                        el.status === ElectionStatus.DIJADWALKAN) && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void changeStatus(el, ElectionStatus.BERLANGSUNG)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Aktifkan Pemilihan
                        </button>
                      )}

                    {isSuperAdmin && el.status === ElectionStatus.BERLANGSUNG && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void changeStatus(el, ElectionStatus.DITUTUP)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#B27B12] text-white rounded-lg hover:bg-[#96650D] cursor-pointer disabled:opacity-60"
                      >
                        <Square className="w-3.5 h-3.5" />
                        Tutup Pemilihan
                      </button>
                    )}

                    {isSuperAdmin && el.status === ElectionStatus.DITUTUP && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void changeStatus(el, ElectionStatus.DIUMUMKAN)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        Publikasikan Hasil
                      </button>
                    )}

                    {el.status === ElectionStatus.DIUMUMKAN && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#003366]">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        Hasil Resmi Terbit
                      </span>
                    )}

                    {isSuperAdmin && !locked && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(el)}
                        className="p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 rounded-lg cursor-pointer"
                        title="Hapus pemilihan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Pemilihan */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Pengaturan Pemilihan' : 'Buat Kegiatan Pemilihan Baru'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSave(e)} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Kegiatan *
            </label>
            <input
              type="text"
              required
              value={form.namaKegiatan}
              onChange={(e) => setForm({ ...form, namaKegiatan: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="Pemilihan Ketua & Wakil Ketua OSIS 2026/2027"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi</label>
            <textarea
              rows={2}
              value={form.deskripsi}
              onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Jenis Pemilihan
            </label>
            <select
              value={form.jenisPemilihan}
              onChange={(e) =>
                setForm({ ...form, jenisPemilihan: e.target.value as ElectionType })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {Object.values(ElectionType).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Peserta yang Berhak Memilih
            </label>
            <select
              value={form.pesertaBerhak}
              onChange={(e) =>
                setForm({
                  ...form,
                  pesertaBerhak: e.target.value as 'semua_aktif' | 'kelas_tertentu',
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="semua_aktif">Seluruh Siswa Aktif</option>
              <option value="kelas_tertentu">Kelas Tertentu Saja</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
            <input
              type="date"
              required
              value={form.tanggalMulai}
              onChange={(e) => setForm({ ...form, tanggalMulai: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Mulai</label>
            <input
              type="time"
              required
              value={form.jamMulai}
              onChange={(e) => setForm({ ...form, jamMulai: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tanggal Selesai
            </label>
            <input
              type="date"
              required
              value={form.tanggalSelesai}
              onChange={(e) => setForm({ ...form, tanggalSelesai: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Selesai</label>
            <input
              type="time"
              required
              value={form.jamSelesai}
              onChange={(e) => setForm({ ...form, jamSelesai: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {form.pesertaBerhak === 'kelas_tertentu' && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Pilih Kelas yang Diikutsertakan
              </label>
              <div className="flex flex-wrap gap-2">
                {classChoices.map((k) => {
                  const active = form.kelasDiikutsertakan.includes(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => toggleClass(k)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#003366] text-white border-[#003366]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {k}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Buat Pemilihan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Kegiatan Pemilihan"
        description={`Yakin ingin menghapus "${deleteTarget?.namaKegiatan}"?`}
        confirmLabel="Hapus Pemilihan"
        danger
        loading={saving}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
