import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { History, Plus, Shield, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/services';
import {
  formatIndonesianDateTime,
  ROLE_LABELS,
  UserRole,
  type AuditLogRecord,
  type StaffInvite,
  type UserProfile,
} from '../types/evoting';
import { Modal, SectionHeader, ToastBanner } from '../components/ui/Primitives';

interface UsersAuditPageProps {
  profile: UserProfile;
}

export function UsersAuditPage({ profile }: UsersAuditPageProps) {
  const isSuperAdmin = profile.role === UserRole.SUPER_ADMIN;
  const [tab, setTab] = useState<'users' | 'audit'>(isSuperAdmin ? 'users' : 'audit');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<
    UserRole.SUPER_ADMIN | UserRole.PANITIA | UserRole.PENGAWAS
  >(UserRole.PANITIA);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      if (isSuperAdmin) {
        const [uSnap, iSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(150))),
          getDocs(query(collection(db, 'staff_invites'), limit(100))),
        ]);
        setUsers(uSnap.docs.map((d) => d.data() as UserProfile));
        setInvites(
          iSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StaffInvite, 'id'>),
          }))
        );
      }

      const lSnap = await getDocs(
        query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(100))
      );
      setLogs(
        lSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuditLogRecord, 'id'>),
        }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users / audit_logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [isSuperAdmin]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim().toLowerCase();
    if (!email || !inviteName.trim()) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'staff_invites', email), {
        email,
        displayName: inviteName.trim().slice(0, 120),
        role: inviteRole,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await logAudit(
        profile,
        'Tambah Hak Akses Petugas',
        email,
        `Ditetapkan sebagai ${ROLE_LABELS[inviteRole]}.`
      );
      setInviteEmail('');
      setInviteName('');
      setModalOpen(false);
      setToast({
        tone: 'success',
        message: `Peran ${ROLE_LABELS[inviteRole]} telah ditetapkan untuk ${email}. Berlaku saat login pertama.`,
      });
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `staff_invites/${email}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInvite = async (email: string) => {
    try {
      await deleteDoc(doc(db, 'staff_invites', email));
      await logAudit(profile, 'Cabut Undangan Petugas', email, 'Undangan peran dihapus.');
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `staff_invites/${email}`);
    }
  };

  const handleRoleChange = async (u: UserProfile, nextRole: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await logAudit(
        profile,
        'Ubah Hak Akses Pengguna',
        u.email,
        `Peran diubah dari ${ROLE_LABELS[u.role]} menjadi ${ROLE_LABELS[nextRole]}.`
      );
      setToast({ tone: 'success', message: `Peran ${u.displayName} diperbarui.` });
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title={isSuperAdmin ? 'Manajemen Pengguna & Audit Log' : 'Audit Log Sistem'}
        description="Kelola hak akses administrator, panitia, pengawas, dan periksa catatan aktivitas konfigurasi tanpa isi pilihan suara."
        actions={
          <div className="flex items-center gap-2">
            {isSuperAdmin && (
              <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setTab('users')}
                  className={`px-3 py-1.5 font-semibold rounded-md cursor-pointer ${
                    tab === 'users' ? 'bg-white text-[#003366] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Pengguna &amp; Role
                </button>
                <button
                  type="button"
                  onClick={() => setTab('audit')}
                  className={`px-3 py-1.5 font-semibold rounded-md cursor-pointer ${
                    tab === 'audit' ? 'bg-white text-[#003366] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Audit Log
                </button>
              </div>
            )}
            {isSuperAdmin && tab === 'users' && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[#003366] text-white rounded-lg hover:bg-[#002347] cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tetapkan Role Staff
              </button>
            )}
          </div>
        }
      />

      {toast && (
        <ToastBanner tone={toast.tone} message={toast.message} onClose={() => setToast(null)} />
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Memuat data pengguna dan catatan audit...
        </div>
      ) : tab === 'users' && isSuperAdmin ? (
        <div className="space-y-6">
          {/* Daftar Undangan Petugas */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0B7C82]" />
              <h3 className="text-sm font-bold text-[#003366]">
                Penetapan Role Petugas (Pra-Login)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-[#5A6C80]">
                  <tr>
                    <th className="px-4 py-3">Email Google</th>
                    <th className="px-4 py-3">Nama Petugas</th>
                    <th className="px-4 py-3">Peran</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invites.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 text-xs font-mono">{inv.email}</td>
                      <td className="px-4 py-3 font-medium">{inv.displayName}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-[#0B7C82]">
                        {ROLE_LABELS[inv.role]}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteInvite(inv.id)}
                          className="p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 rounded-md cursor-pointer"
                          title="Hapus undangan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {invites.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">
                        Belum ada penetapan email panitia atau pengawas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daftar Pengguna Aktif */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-[#003366]">Akun Pengguna Terdaftar</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-[#5A6C80]">
                  <tr>
                    <th className="px-4 py-3">Nama</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Kelas / NIS</th>
                    <th className="px-4 py-3">Hak Akses</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="px-4 py-3 font-medium text-[#0F243C]">{u.displayName}</td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-600">{u.email}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {u.kelas ? `${u.kelas} · ${u.nis}` : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-[#003366]"
                        >
                          {Object.values(UserRole).map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <History className="w-4 h-4 text-[#003366]" />
            <h3 className="text-sm font-bold text-[#003366]">
              Catatan Aktivitas Sistem (Tanpa Pilihan Kandidat)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-[#5A6C80]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Waktu</th>
                  <th className="px-4 py-3 whitespace-nowrap">Aktor</th>
                  <th className="px-4 py-3 whitespace-nowrap">Aktivitas</th>
                  <th className="px-4 py-3 whitespace-nowrap">Target</th>
                  <th className="px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatIndonesianDateTime(l.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div className="font-semibold text-[#0F243C]">{l.actorName}</div>
                      <div className="text-slate-500">{l.actorRole}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#003366] whitespace-nowrap">
                      {l.action}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {l.target}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{l.detail}</td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                      Belum ada catatan aktivitas sistem.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title="Tetapkan Akun Panitia / Pengawas / Admin"
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Google Petugas *
            </label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="panitia@gmail.com"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Hak Akses</label>
            <select
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(
                  e.target.value as
                    | UserRole.SUPER_ADMIN
                    | UserRole.PANITIA
                    | UserRole.PENGAWAS
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value={UserRole.PANITIA}>Panitia Pemilihan</option>
              <option value={UserRole.PENGAWAS}>Pengawas Pemilihan</option>
              <option value={UserRole.SUPER_ADMIN}>Super Admin</option>
            </select>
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
              {saving ? 'Menyimpan...' : 'Simpan Hak Akses'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
