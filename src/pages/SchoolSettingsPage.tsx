import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Download, Save } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/services';
import {
  SCHOOL_LOGO_URL,
  UserRole,
  type CandidateRecord,
  type ElectionRecord,
  type SchoolSettingsRecord,
  type StudentRecord,
  type UserProfile,
} from '../types/evoting';
import { SchoolLogo, SectionHeader, ToastBanner } from '../components/ui/Primitives';

interface SchoolSettingsPageProps {
  profile: UserProfile;
  settings: SchoolSettingsRecord | null;
  elections: ElectionRecord[];
  candidates: CandidateRecord[];
  students: StudentRecord[];
  onRefresh: () => Promise<void>;
}

export function SchoolSettingsPage({
  profile,
  settings,
  elections,
  candidates,
  students,
  onRefresh,
}: SchoolSettingsPageProps) {
  const isSuperAdmin = profile.role === UserRole.SUPER_ADMIN;
  const [form, setForm] = useState({
    namaSekolah: "SMK IT Lampung Qur'anic Bilingual School",
    namaAplikasi: 'E-VOTING LQBS',
    alamat: 'Jl. Soekarno Hatta, Bandar Lampung, Lampung',
    tahunAjaran: '2026/2027',
    kepalaSekolah: '',
    ketuaPanitia: '',
    namaPengawas: '',
    logoUrl: SCHOOL_LOGO_URL,
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    if (settings) {
      setForm({
        namaSekolah: settings.namaSekolah,
        namaAplikasi: settings.namaAplikasi,
        alamat: settings.alamat,
        tahunAjaran: settings.tahunAjaran,
        kepalaSekolah: settings.kepalaSekolah,
        ketuaPanitia: settings.ketuaPanitia,
        namaPengawas: settings.namaPengawas,
        logoUrl: settings.logoUrl || SCHOOL_LOGO_URL,
      });
    }
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(doc(db, 'school_settings', 'main'), {
        ...form,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        profile,
        'Perbarui Pengaturan Sekolah',
        form.namaSekolah,
        `Tahun ajaran ${form.tahunAjaran}.`
      );
      setToast({ tone: 'success', message: 'Pengaturan identitas sekolah berhasil disimpan.' });
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'school_settings/main');
    } finally {
      setSaving(false);
    }
  };

  const handleBackupJSON = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      schoolSettings: form,
      elections,
      candidates,
      studentsCount: students.length,
      note: 'Backup administratif tanpa menyertakan pemetaan identitas pemilih terhadap suara.',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-evoting-lqbs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <SectionHeader
        title="Pengaturan Sekolah & Sistem"
        description="Atur identitas resmi sekolah, penandatangan berita acara, dan cadangan konfigurasi."
        actions={
          <button
            type="button"
            onClick={handleBackupJSON}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-white border border-slate-300 text-[#003366] rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Unduh Backup JSON
          </button>
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center gap-4 pb-5 border-b border-slate-100">
          <SchoolLogo className="w-16 h-16 border border-slate-200 p-1" />
          <div>
            <p className="text-sm font-bold text-[#003366]">Logo Resmi Sekolah</p>
            <p className="text-xs text-[#5A6C80] mt-0.5">
              Ditampilkan otomatis pada halaman login, sidebar dashboard, bilik suara, dan Berita Acara.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Sekolah / Instansi
            </label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.namaSekolah}
              onChange={(e) => setForm({ ...form, namaSekolah: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Aplikasi</label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.namaAplikasi}
              onChange={(e) => setForm({ ...form, namaAplikasi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Ajaran</label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.tahunAjaran}
              onChange={(e) => setForm({ ...form, tahunAjaran: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Sekolah</label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Kepala Sekolah
            </label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.kepalaSekolah}
              onChange={(e) => setForm({ ...form, kepalaSekolah: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Ketua Panitia
            </label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.ketuaPanitia}
              onChange={(e) => setForm({ ...form, ketuaPanitia: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Saksi / Pengawas Pemilihan
            </label>
            <input
              type="text"
              disabled={!isSuperAdmin}
              value={form.namaPengawas}
              onChange={(e) => setForm({ ...form, namaPengawas: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>

        {isSuperAdmin && (
          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
