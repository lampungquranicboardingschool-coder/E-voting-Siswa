import React, { useMemo, useRef, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Award,
  Edit2,
  Eye,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logAudit, uploadCandidatePhoto } from '../lib/services';
import {
  ElectionStatus,
  generateSafeId,
  UserRole,
  type CandidateRecord,
  type ElectionRecord,
  type UserProfile,
} from '../types/evoting';
import {
  CandidateAvatar,
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  ToastBanner,
} from '../components/ui/Primitives';

interface CandidatesPageProps {
  profile: UserProfile;
  elections: ElectionRecord[];
  activeElection: ElectionRecord | null;
  onSelectElection: (id: string) => void;
  candidates: CandidateRecord[];
  onRefresh: () => Promise<void>;
}

const emptyCandidate = {
  nomorUrut: 1,
  fotoUrl: '',
  namaKetua: '',
  namaWakilKetua: '',
  kelas: '',
  visi: '',
  misi: '',
  programKerja: '',
  motto: '',
  profilSingkat: '',
  status: 'aktif' as 'aktif' | 'nonaktif',
};

export function CandidatesPage({
  profile,
  elections,
  activeElection,
  onSelectElection,
  candidates,
  onRefresh,
}: CandidatesPageProps) {
  const canManage =
    profile.role === UserRole.SUPER_ADMIN || profile.role === UserRole.PANITIA;
  const electionLocked =
    activeElection &&
    activeElection.status !== ElectionStatus.DRAFT &&
    activeElection.status !== ElectionStatus.DIJADWALKAN;
  const canEditExisting =
    profile.role === UserRole.SUPER_ADMIN || (canManage && !electionLocked);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<CandidateRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CandidateRecord | null>(null);
  const [editing, setEditing] = useState<CandidateRecord | null>(null);
  const [form, setForm] = useState(emptyCandidate);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const electionCandidates = useMemo(
    () =>
      candidates
        .filter((c) => c.electionId === activeElection?.id)
        .sort((a, b) => a.nomorUrut - b.nomorUrut),
    [candidates, activeElection]
  );

  const openCreate = () => {
    const nextNum =
      electionCandidates.length > 0
        ? Math.max(...electionCandidates.map((c) => c.nomorUrut)) + 1
        : 1;
    setEditing(null);
    setForm({ ...emptyCandidate, nomorUrut: nextNum });
    setModalOpen(true);
  };

  const openEdit = (c: CandidateRecord) => {
    setEditing(c);
    setForm({
      nomorUrut: c.nomorUrut,
      fotoUrl: c.fotoUrl,
      namaKetua: c.namaKetua,
      namaWakilKetua: c.namaWakilKetua,
      kelas: c.kelas,
      visi: c.visi,
      misi: c.misi,
      programKerja: c.programKerja,
      motto: c.motto,
      profilSingkat: c.profilSingkat,
      status: c.status,
    });
    setModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeElection) return;
    setUploading(true);
    try {
      const url = await uploadCandidatePhoto(file, activeElection.id);
      setForm((prev) => ({ ...prev, fotoUrl: url }));
      setToast({ tone: 'success', message: 'Foto kandidat berhasil diunggah ke Firebase Storage.' });
    } catch (error) {
      setToast({
        tone: 'error',
        message:
          error instanceof Error
            ? `Unggah foto gagal (${error.message}). Pastikan Firebase Storage sudah aktif atau gunakan URL foto langsung.`
            : 'Gagal mengunggah foto kandidat.',
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeElection) return;
    if (!form.namaKetua.trim() || !form.kelas.trim()) {
      setToast({ tone: 'error', message: 'Nama Ketua dan Kelas wajib diisi.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        electionId: activeElection.id,
        nomorUrut: Number(form.nomorUrut) || 1,
        fotoUrl: form.fotoUrl.trim().slice(0, 800),
        namaKetua: form.namaKetua.trim().slice(0, 120),
        namaWakilKetua: form.namaWakilKetua.trim().slice(0, 120),
        kelas: form.kelas.trim().slice(0, 80),
        visi: form.visi.trim().slice(0, 1000),
        misi: form.misi.trim().slice(0, 2000),
        programKerja: form.programKerja.trim().slice(0, 2000),
        motto: form.motto.trim().slice(0, 300),
        profilSingkat: form.profilSingkat.trim().slice(0, 1000),
        status: form.status,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'candidates', editing.id), payload);
        await logAudit(
          profile,
          'Perbarui Kandidat',
          `No. ${payload.nomorUrut} - ${payload.namaKetua}`,
          `Diperbarui pada kegiatan ${activeElection.namaKegiatan}.`
        );
        setToast({ tone: 'success', message: 'Data kandidat berhasil diperbarui.' });
      } else {
        const cid = generateSafeId('knd');
        await setDoc(doc(db, 'candidates', cid), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAudit(
          profile,
          'Tambah Kandidat Baru',
          `No. ${payload.nomorUrut} - ${payload.namaKetua}`,
          `Ditambahkan pada kegiatan ${activeElection.namaKegiatan}.`
        );
        setToast({ tone: 'success', message: 'Kandidat baru berhasil ditambahkan.' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(
        error,
        editing ? OperationType.UPDATE : OperationType.CREATE,
        'candidates'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !activeElection) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'candidates', deleteTarget.id));
      await logAudit(
        profile,
        'Hapus Kandidat',
        `No. ${deleteTarget.nomorUrut} - ${deleteTarget.namaKetua}`,
        `Dihapus dari kegiatan ${activeElection.namaKegiatan}.`
      );
      setToast({ tone: 'success', message: 'Kandidat berhasil dihapus.' });
      setDeleteTarget(null);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `candidates/${deleteTarget.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Manajemen Kandidat"
        description="Kelola profil pasangan/calon kandidat, nomor urut, visi, misi, dan program kerja."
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
            {canManage && activeElection && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tambah Kandidat
              </button>
            )}
          </>
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      {electionLocked && profile.role === UserRole.PANITIA && (
        <ToastBanner
          tone="info"
          message="Pemilihan sudah dimulai atau selesai. Perubahan data kandidat dibatasi hanya untuk Super Admin dan tercatat di audit log."
        />
      )}

      {!activeElection ? (
        <EmptyState
          icon={<Award className="w-6 h-6" />}
          title="Belum Ada Kegiatan Pemilihan"
          description="Buat kegiatan pemilihan terlebih dahulu pada menu Pengaturan Pemilihan sebelum menambahkan kandidat."
        />
      ) : electionCandidates.length === 0 ? (
        <EmptyState
          icon={<Award className="w-6 h-6" />}
          title="Belum Ada Kandidat Terdaftar"
          description={`Tambahkan calon kandidat untuk "${activeElection.namaKegiatan}".`}
          action={
            canManage ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Kandidat Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
          {electionCandidates.map((c) => (
            <article
              key={c.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="relative">
                <CandidateAvatar
                  fotoUrl={c.fotoUrl}
                  namaKetua={c.namaKetua}
                  nomorUrut={c.nomorUrut}
                  className="w-full h-56"
                />
                <div className="absolute top-3 left-3 w-11 h-11 rounded-lg bg-[#003366] text-white border border-[#C99020] flex flex-col items-center justify-center leading-none">
                  <span className="text-[9px] text-[#E5C168]">No.</span>
                  <span className="text-base font-bold font-display tabular-nums">
                    {String(c.nomorUrut).padStart(2, '0')}
                  </span>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-xs text-[#5A6C80] mb-1">
                  <span className="truncate">{c.kelas}</span>
                  <span aria-hidden="true">·</span>
                  <span className={c.status === 'aktif' ? 'text-emerald-700 font-semibold shrink-0' : 'text-slate-500 font-semibold shrink-0'}>
                    {c.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>

                <h3 className="text-lg font-bold text-[#003366] leading-snug">
                  {c.namaKetua}
                  {c.namaWakilKetua ? ` & ${c.namaWakilKetua}` : ''}
                </h3>

                {c.motto && (
                  <p className="mt-1.5 text-xs italic text-[#A87512]">"{c.motto}"</p>
                )}

                <div className="mt-4 space-y-2.5 text-xs text-slate-600 flex-1">
                  <div>
                    <p className="font-semibold text-[#0F243C]">Visi</p>
                    <p className="line-clamp-3 mt-0.5 leading-relaxed">{c.visi || '-'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#0F243C]">Misi</p>
                    <p className="line-clamp-3 mt-0.5 whitespace-pre-line leading-relaxed">
                      {c.misi || '-'}
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewTarget(c)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#F6F8FB] text-[#003366] rounded-lg hover:bg-slate-200/70 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview Kartu
                  </button>
                  {canEditExisting && (
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="p-2 text-slate-600 hover:bg-slate-100 hover:text-[#003366] rounded-lg cursor-pointer"
                      title="Edit kandidat"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                  {canManage && !electionLocked && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      className="p-2 text-slate-600 hover:bg-red-50 hover:text-red-600 rounded-lg cursor-pointer"
                      title="Hapus kandidat"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Data Kandidat' : 'Tambah Kandidat Baru'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSave(e)} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Urut *</label>
            <input
              type="number"
              min={1}
              max={50}
              required
              value={form.nomorUrut}
              onChange={(e) => setForm({ ...form, nomorUrut: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status Kandidat</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as 'aktif' | 'nonaktif' })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ketua *</label>
            <input
              type="text"
              required
              value={form.namaKetua}
              onChange={(e) => setForm({ ...form, namaKetua: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Wakil Ketua (opsional)
            </label>
            <input
              type="text"
              value={form.namaWakilKetua}
              onChange={(e) => setForm({ ...form, namaWakilKetua: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas *</label>
            <input
              type="text"
              required
              value={form.kelas}
              onChange={(e) => setForm({ ...form, kelas: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="XI RPL 1 / XI TKJ 1"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Foto Kandidat</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={form.fotoUrl}
                onChange={(e) => setForm({ ...form, fotoUrl: e.target.value })}
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="https://... atau unggah file di samping"
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handlePhotoUpload(e)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold bg-[#0B7C82] text-white rounded-lg hover:bg-[#09676C] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                {uploading ? 'Mengunggah...' : 'Unggah Foto'}
              </button>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Motto</label>
            <input
              type="text"
              value={form.motto}
              onChange={(e) => setForm({ ...form, motto: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Profil Singkat</label>
            <textarea
              rows={2}
              value={form.profilSingkat}
              onChange={(e) => setForm({ ...form, profilSingkat: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Visi</label>
            <textarea
              rows={2}
              value={form.visi}
              onChange={(e) => setForm({ ...form, visi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Misi</label>
            <textarea
              rows={3}
              value={form.misi}
              onChange={(e) => setForm({ ...form, misi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Program Kerja</label>
            <textarea
              rows={3}
              value={form.programKerja}
              onChange={(e) => setForm({ ...form, programKerja: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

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
              disabled={saving || uploading}
              className="px-5 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Kandidat'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Preview Kartu */}
      <Modal
        open={Boolean(previewTarget)}
        title={
          previewTarget
            ? `Profil Kandidat No. ${String(previewTarget.nomorUrut).padStart(2, '0')}`
            : ''
        }
        onClose={() => setPreviewTarget(null)}
      >
        {previewTarget && (
          <div className="space-y-5">
            <div className="rounded-xl overflow-hidden border border-slate-200">
              <CandidateAvatar
                fotoUrl={previewTarget.fotoUrl}
                namaKetua={previewTarget.namaKetua}
                nomorUrut={previewTarget.nomorUrut}
                className="w-full h-64"
              />
            </div>
            <div>
              <p className="text-xs text-[#5A6C80] font-medium">{previewTarget.kelas}</p>
              <h3 className="text-2xl font-bold text-[#003366] mt-0.5">
                {previewTarget.namaKetua}
                {previewTarget.namaWakilKetua ? ` & ${previewTarget.namaWakilKetua}` : ''}
              </h3>
              {previewTarget.motto && (
                <p className="text-sm italic text-[#A87512] mt-1">"{previewTarget.motto}"</p>
              )}
            </div>
            {previewTarget.profilSingkat && (
              <div>
                <h4 className="text-xs font-bold text-[#003366] mb-1">Profil Singkat</h4>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {previewTarget.profilSingkat}
                </p>
              </div>
            )}
            <div>
              <h4 className="text-xs font-bold text-[#003366] mb-1">Visi</h4>
              <p className="text-sm text-slate-700 leading-relaxed">{previewTarget.visi || '-'}</p>
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#003366] mb-1">Misi</h4>
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {previewTarget.misi || '-'}
              </p>
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#003366] mb-1">Program Kerja</h4>
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {previewTarget.programKerja || '-'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Kandidat"
        description={`Yakin ingin menghapus kandidat No. ${deleteTarget?.nomorUrut} (${deleteTarget?.namaKetua})? Penghapusan hanya diizinkan sebelum pemilihan dimulai.`}
        confirmLabel="Hapus Kandidat"
        danger
        loading={saving}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
