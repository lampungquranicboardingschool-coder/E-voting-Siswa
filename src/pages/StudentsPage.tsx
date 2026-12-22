import React, { useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/services';
import { exportStudentsExcel, parseStudentsExcel } from '../lib/exports';
import {
  DEFAULT_CLASSES,
  generateSafeId,
  inferTingkatFromKelas,
  UserRole,
  type ElectionRecord,
  type StudentRecord,
  type UserProfile,
  type VoterStatusRecord,
} from '../types/evoting';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  ToastBanner,
} from '../components/ui/Primitives';

interface StudentsPageProps {
  profile: UserProfile;
  students: StudentRecord[];
  activeElection: ElectionRecord | null;
  voterStatuses: VoterStatusRecord[];
  onRefresh: () => Promise<void>;
}

const emptyForm = {
  nis: '',
  nisn: '',
  namaLengkap: '',
  jenisKelamin: 'L' as 'L' | 'P',
  kelas: 'X RPL 1',
  tahunMasuk: '2026',
  username: '',
  email: '',
  statusAkun: 'aktif' as 'aktif' | 'nonaktif',
};

export function StudentsPage({
  profile,
  students,
  activeElection,
  voterStatuses,
  onRefresh,
}: StudentsPageProps) {
  const isSuperAdmin = profile.role === UserRole.SUPER_ADMIN;
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRecord | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const votedStudentIds = useMemo(() => {
    const s = new Set<string>();
    voterStatuses.forEach((vs) => {
      if (vs.hasVoted) s.add(vs.studentId);
    });
    return s;
  }, [voterStatuses]);

  const classOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_CLASSES);
    students.forEach((st) => set.add(st.kelas));
    return Array.from(set).sort();
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const matchClass = classFilter === 'ALL' || s.kelas === classFilter;
      const matchSearch =
        !q ||
        s.namaLengkap.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q);
      return matchClass && matchSearch;
    });
  }, [students, search, classFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (s: StudentRecord) => {
    setEditing(s);
    setForm({
      nis: s.nis,
      nisn: s.nisn,
      namaLengkap: s.namaLengkap,
      jenisKelamin: s.jenisKelamin,
      kelas: s.kelas,
      tahunMasuk: s.tahunMasuk,
      username: s.username,
      email: s.email,
      statusAkun: s.statusAkun,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nis.trim() || !form.namaLengkap.trim()) {
      setToast({ tone: 'error', message: 'NIS dan Nama Lengkap wajib diisi.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nis: form.nis.trim().slice(0, 32),
        nisn: form.nisn.trim().slice(0, 32),
        namaLengkap: form.namaLengkap.trim().slice(0, 140),
        jenisKelamin: form.jenisKelamin,
        kelas: form.kelas.trim().slice(0, 40),
        tingkat: inferTingkatFromKelas(form.kelas),
        tahunMasuk: form.tahunMasuk.trim().slice(0, 10),
        username: (
          form.username.trim() ||
          form.namaLengkap.trim().toLowerCase().replace(/[^a-z0-9]/g, '.')
        ).slice(0, 64),
        email: form.email.trim().toLowerCase().slice(0, 160),
        statusAkun: form.statusAkun,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'students', editing.id), payload);
        await logAudit(
          profile,
          'Perbarui Data Siswa',
          `${payload.namaLengkap} (${payload.nis})`,
          `Kelas ${payload.kelas}, status akun ${payload.statusAkun}.`
        );
        setToast({ tone: 'success', message: 'Data siswa berhasil diperbarui.' });
      } else {
        const studentId = generateSafeId(`st_${form.nis.trim().replace(/\W+/g, '')}`);
        await setDoc(doc(db, 'students', studentId), {
          ...payload,
          linkedUid: '',
          createdAt: serverTimestamp(),
        });
        await logAudit(
          profile,
          'Tambah Siswa Baru',
          `${payload.namaLengkap} (${payload.nis})`,
          `Terdaftar pada kelas ${payload.kelas}.`
        );
        setToast({ tone: 'success', message: 'Siswa baru berhasil ditambahkan.' });
      }

      setModalOpen(false);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(
        error,
        editing ? OperationType.UPDATE : OperationType.CREATE,
        'students'
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (s: StudentRecord) => {
    const nextStatus = s.statusAkun === 'aktif' ? 'nonaktif' : 'aktif';
    try {
      await updateDoc(doc(db, 'students', s.id), {
        statusAkun: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        profile,
        nextStatus === 'aktif' ? 'Aktifkan Akun Siswa' : 'Nonaktifkan Akun Siswa',
        `${s.namaLengkap} (${s.nis})`,
        `Status diubah menjadi ${nextStatus}.`
      );
      setToast({
        tone: 'success',
        message: `Akun ${s.namaLengkap} diubah menjadi ${nextStatus === 'aktif' ? 'Aktif' : 'Nonaktif'}.`,
      });
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `students/${s.id}`);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'students', deleteTarget.id));
      await logAudit(
        profile,
        'Hapus Data Siswa',
        `${deleteTarget.namaLengkap} (${deleteTarget.nis})`,
        'Data siswa dihapus dari master pemilih.'
      );
      setToast({ tone: 'success', message: `Data ${deleteTarget.namaLengkap} berhasil dihapus.` });
      setDeleteTarget(null);
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `students/${deleteTarget.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const rows = await parseStudentsExcel(file);
      if (rows.length === 0) {
        setToast({
          tone: 'error',
          message: 'Tidak ada baris valid ditemukan. Pastikan kolom minimal berisi NIS dan Nama Lengkap.',
        });
        return;
      }

      const chunks = Math.min(rows.length, 400);
      const batch = writeBatch(db);
      for (let i = 0; i < chunks; i++) {
        const r = rows[i];
        const id = `st_${r.nis.replace(/[^a-zA-Z0-9]/g, '') || generateSafeId('row')}`;
        batch.set(doc(db, 'students', id), {
          ...r,
          linkedUid: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit(
        profile,
        'Impor Excel Data Siswa',
        file.name,
        `Berhasil mengimpor ${chunks} data siswa pemilih.`
      );
      setToast({
        tone: 'success',
        message: `Berhasil mengimpor ${chunks} data siswa dari ${file.name}.`,
      });
      await onRefresh();
    } catch (error) {
      setToast({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Gagal membaca file Excel.',
      });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Manajemen Data Siswa & Pemilih"
        description={
          activeElection
            ? `Status hak pilih ditampilkan untuk kegiatan: ${activeElection.namaKegiatan} (tanpa pilihan kandidat).`
            : 'Kelola master data siswa yang memenuhi syarat sebagai pemilih.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => exportStudentsExcel(filtered, activeElection ? votedStudentIds : undefined)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-white border border-slate-300 text-[#0F243C] rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Ekspor Excel
            </button>
            {isSuperAdmin && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => void handleImportExcel(e)}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={importing}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-[#0B7C82] text-white rounded-lg hover:bg-[#09676C] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  {importing ? 'Mengimpor...' : 'Impor Excel'}
                </button>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Siswa
                </button>
              </>
            )}
          </>
        }
      />

      {toast && (
        <ToastBanner
          tone={toast.tone}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama lengkap, NIS, NISN, atau email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
          />
        </div>
        <div className="flex items-center gap-3">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
          >
            <option value="ALL">Semua Kelas</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <span className="text-xs text-[#5A6C80] whitespace-nowrap tabular-nums">
            {filtered.length} dari {students.length} siswa
          </span>
        </div>
      </div>

      {/* Tabel Data */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="Belum Ada Data Siswa"
          description="Tambahkan data siswa satu per satu atau impor melalui file Excel (.xlsx) dengan kolom NIS, NISN, Nama Lengkap, JK, Kelas, Tahun Masuk, Username, dan Email."
          action={
            isSuperAdmin ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Siswa Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-[#5A6C80]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">NIS / NISN</th>
                  <th className="px-4 py-3 whitespace-nowrap">Nama Lengkap</th>
                  <th className="px-4 py-3 whitespace-nowrap">JK</th>
                  <th className="px-4 py-3 whitespace-nowrap">Kelas</th>
                  <th className="px-4 py-3 whitespace-nowrap">Masuk</th>
                  <th className="px-4 py-3 whitespace-nowrap">Akun / Email</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status Akun</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status Hak Pilih</th>
                  {isSuperAdmin && (
                    <th className="px-4 py-3 text-right whitespace-nowrap">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const hasVoted = votedStudentIds.has(s.id);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="font-medium text-[#0F243C]">{s.nis}</div>
                        <div className="text-slate-500">{s.nisn || '-'}</div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F243C] whitespace-nowrap">
                        {s.namaLengkap}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{s.jenisKelamin}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">{s.kelas}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">{s.tahunMasuk}</td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <div className="text-slate-800">{s.username}</div>
                        <div className="text-slate-500">{s.email || 'Belum diisi'}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold">
                        {s.statusAkun === 'aktif' ? (
                          <span className="text-emerald-700">Aktif</span>
                        ) : (
                          <span className="text-slate-500">Nonaktif</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold">
                        {hasVoted ? (
                          <span className="text-[#0B7C82]">Sudah Memilih</span>
                        ) : (
                          <span className="text-[#B27B12]">Belum Memilih</span>
                        )}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#003366] cursor-pointer"
                              title="Edit siswa"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleStatus(s)}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#0B7C82] cursor-pointer"
                              title={s.statusAkun === 'aktif' ? 'Nonaktifkan siswa' : 'Aktifkan siswa'}
                            >
                              {s.statusAkun === 'aktif' ? (
                                <UserX className="w-4 h-4" />
                              ) : (
                                <UserCheck className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              title="Hapus siswa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Info format Excel */}
      <p className="text-xs text-[#5A6C80]">
        Format impor Excel yang didukung: kolom <span className="font-mono">NIS</span>,{' '}
        <span className="font-mono">NISN</span>, <span className="font-mono">Nama Lengkap</span>,{' '}
        <span className="font-mono">JK</span> (L/P), <span className="font-mono">Kelas</span>,{' '}
        <span className="font-mono">Tahun Masuk</span>, <span className="font-mono">Username</span>,{' '}
        <span className="font-mono">Email</span> (untuk pencocokan login Google otomatis siswa).
      </p>

      {/* Modal Tambah/Edit */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSave(e)} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NIS *</label>
            <input
              type="text"
              required
              value={form.nis}
              onChange={(e) => setForm({ ...form, nis: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
              placeholder="2401001"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NISN</label>
            <input
              type="text"
              value={form.nisn}
              onChange={(e) => setForm({ ...form, nisn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
              placeholder="0081234567"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
            <input
              type="text"
              required
              value={form.namaLengkap}
              onChange={(e) => setForm({ ...form, namaLengkap: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
            <select
              value={form.jenisKelamin}
              onChange={(e) => setForm({ ...form, jenisKelamin: e.target.value as 'L' | 'P' })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="L">Laki-laki (L)</option>
              <option value="P">Perempuan (P)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas *</label>
            <input
              list="lqbs-classes"
              required
              value={form.kelas}
              onChange={(e) => setForm({ ...form, kelas: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <datalist id="lqbs-classes">
              {DEFAULT_CLASSES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Masuk</label>
            <input
              type="text"
              value={form.tahunMasuk}
              onChange={(e) => setForm({ ...form, tahunMasuk: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="2026"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
            <input
              type="text"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="nama.siswa"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Akun Google Siswa
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="siswa@gmail.com"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status Akun</label>
            <select
              value={form.statusAkun}
              onChange={(e) =>
                setForm({ ...form, statusAkun: e.target.value as 'aktif' | 'nonaktif' })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-4 border-t border-slate-200 mt-2">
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
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Tambah Siswa'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Siswa"
        description={`Yakin ingin menghapus data siswa "${deleteTarget?.namaLengkap}" (NIS ${deleteTarget?.nis})? Tindakan ini tidak memengaruhi surat suara anonim yang sudah tersimpan.`}
        confirmLabel="Hapus Siswa"
        danger
        loading={saving}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
