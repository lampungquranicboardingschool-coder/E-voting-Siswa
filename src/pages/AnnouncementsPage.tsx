import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/services';
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  AnnouncementCategory,
  formatIndonesianDateTime,
  generateSafeId,
  UserRole,
  type AnnouncementRecord,
  type ElectionRecord,
  type UserProfile,
} from '../types/evoting';
import {
  EmptyState,
  Modal,
  SectionHeader,
  ToastBanner,
} from '../components/ui/Primitives';

interface AnnouncementsPageProps {
  profile: UserProfile;
  elections: ElectionRecord[];
  announcements: AnnouncementRecord[];
  onRefresh: () => Promise<void>;
}

export function AnnouncementsPage({
  profile,
  elections,
  announcements,
  onRefresh,
}: AnnouncementsPageProps) {
  const canManage =
    profile.role === UserRole.SUPER_ADMIN || profile.role === UserRole.PANITIA;

  const [modalOpen, setModalOpen] = useState(false);
  const [judul, setJudul] = useState('');
  const [isi, setIsi] = useState('');
  const [kategori, setKategori] = useState<AnnouncementCategory>(AnnouncementCategory.PENGUMUMAN);
  const [electionId, setElectionId] = useState(elections[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judul.trim() || !isi.trim()) return;
    setSaving(true);
    try {
      const id = generateSafeId('ann');
      await setDoc(doc(db, 'announcements', id), {
        electionId: electionId || '',
        judul: judul.trim().slice(0, 160),
        isi: isi.trim().slice(0, 1000),
        kategori,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await logAudit(
        profile,
        'Publikasi Pengumuman',
        judul.trim(),
        `Kategori: ${ANNOUNCEMENT_CATEGORY_LABELS[kategori]}.`
      );
      setJudul('');
      setIsi('');
      setModalOpen(false);
      setToast({ tone: 'success', message: 'Pengumuman berhasil dipublikasikan.' });
      await onRefresh();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'announcements');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: AnnouncementRecord) => {
    try {
      await deleteDoc(doc(db, 'announcements', item.id));
      await onRefresh();
      setToast({ tone: 'success', message: 'Pengumuman berhasil dihapus.' });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `announcements/${item.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notifikasi & Pengumuman"
        description="Informasi jadwal, pengingat penggunaan hak pilih, dan pengumuman resmi (tidak pernah memuat pilihan kandidat)."
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Buat Pengumuman
            </button>
          ) : undefined
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      {announcements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="w-6 h-6" />}
          title="Belum Ada Pengumuman"
          description="Pengumuman pemilihan dan pengingat bagi siswa yang belum memilih akan muncul di sini."
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A6C80]">
                  <span className="font-semibold text-[#0B7C82]">
                    {ANNOUNCEMENT_CATEGORY_LABELS[item.kategori]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatIndonesianDateTime(item.createdAt)}</span>
                </div>
                <h3 className="mt-1 text-base font-bold text-[#003366]">{item.judul}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {item.isi}
                </p>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={() => void handleDelete(item)}
                  className="p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                  title="Hapus pengumuman"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title="Buat Notifikasi / Pengumuman Baru"
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
            <select
              value={kategori}
              onChange={(e) => setKategori(e.target.value as AnnouncementCategory)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {Object.values(AnnouncementCategory).map((k) => (
                <option key={k} value={k}>
                  {ANNOUNCEMENT_CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          {elections.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Terkait Pemilihan (opsional)
              </label>
              <select
                value={electionId}
                onChange={(e) => setElectionId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Umum / Semua Pemilihan</option>
                {elections.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.namaKegiatan}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Judul *</label>
            <input
              type="text"
              required
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="Contoh: Pengingat Gunakan Hak Pilih Hari Ini"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Isi Pesan *</label>
            <textarea
              rows={4}
              required
              value={isi}
              onChange={(e) => setIsi(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Mempublikasikan...' : 'Publikasikan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
