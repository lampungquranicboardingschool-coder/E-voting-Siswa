import type { Timestamp } from 'firebase/firestore';

export const SCHOOL_LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-21_at_09.19.10_53e92aa4.jpeg';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'lampungquranicboardingschool@gmail.com';

export const DEFAULT_CLASSES = [
  'X RPL 1',
  'X RPL 2',
  'X TKJ 1',
  'XI RPL 1',
  'XI RPL 2',
  'XI TKJ 1',
  'XII RPL 1',
  'XII RPL 2',
  'XII TKJ 1',
];

export enum UserRole {
  SUPER_ADMIN = 'super_admin',
  PANITIA = 'panitia',
  PENGAWAS = 'pengawas',
  STUDENT = 'student',
}

export enum ElectionStatus {
  DRAFT = 'draft',
  DIJADWALKAN = 'dijadwalkan',
  BERLANGSUNG = 'berlangsung',
  DITUTUP = 'ditutup',
  DIUMUMKAN = 'diumumkan',
}

export enum ElectionType {
  OSIS = 'OSIS',
  KETUA_ANGKATAN = 'Ketua Angkatan',
  DUTA_SEKOLAH = 'Duta Sekolah',
  PERWAKILAN_SISWA = 'Perwakilan Siswa',
  LAINNYA = 'Lainnya',
}

export enum AnnouncementCategory {
  PENGUMUMAN = 'pengumuman',
  SEGERA_DIMULAI = 'segera_dimulai',
  BERLANGSUNG = 'berlangsung',
  PENGINGAT = 'pengingat',
  DITUTUP = 'ditutup',
  HASIL = 'hasil',
}

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.SUPER_ADMIN]: 'Super Admin',
  [UserRole.PANITIA]: 'Panitia Pemilihan',
  [UserRole.PENGAWAS]: 'Pengawas Pemilihan',
  [UserRole.STUDENT]: 'Siswa / Pemilih',
};

export const ELECTION_STATUS_LABELS: Record<ElectionStatus, string> = {
  [ElectionStatus.DRAFT]: 'Draft',
  [ElectionStatus.DIJADWALKAN]: 'Dijadwalkan',
  [ElectionStatus.BERLANGSUNG]: 'Sedang Berlangsung',
  [ElectionStatus.DITUTUP]: 'Ditutup',
  [ElectionStatus.DIUMUMKAN]: 'Hasil Diumumkan',
};

export const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  [AnnouncementCategory.PENGUMUMAN]: 'Pengumuman',
  [AnnouncementCategory.SEGERA_DIMULAI]: 'Segera Dimulai',
  [AnnouncementCategory.BERLANGSUNG]: 'Sedang Berlangsung',
  [AnnouncementCategory.PENGINGAT]: 'Pengingat Pemilih',
  [AnnouncementCategory.DITUTUP]: 'Pemilihan Ditutup',
  [AnnouncementCategory.HASIL]: 'Hasil Diumumkan',
};

export type NavPage =
  | 'dashboard'
  | 'voting'
  | 'students'
  | 'candidates'
  | 'elections'
  | 'monitoring'
  | 'results'
  | 'reports'
  | 'announcements'
  | 'users'
  | 'settings';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  studentId: string;
  nis: string;
  kelas: string;
  status: 'aktif' | 'nonaktif';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole.SUPER_ADMIN | UserRole.PANITIA | UserRole.PENGAWAS;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface StudentRecord {
  id: string;
  nis: string;
  nisn: string;
  namaLengkap: string;
  jenisKelamin: 'L' | 'P';
  kelas: string;
  tingkat: 'X' | 'XI' | 'XII';
  tahunMasuk: string;
  username: string;
  email: string;
  statusAkun: 'aktif' | 'nonaktif';
  linkedUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ElectionRecord {
  id: string;
  namaKegiatan: string;
  deskripsi: string;
  jenisPemilihan: ElectionType;
  tanggalMulai: string;
  jamMulai: string;
  tanggalSelesai: string;
  jamSelesai: string;
  pesertaBerhak: 'semua_aktif' | 'kelas_tertentu';
  kelasDiikutsertakan: string[];
  status: ElectionStatus;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CandidateRecord {
  id: string;
  electionId: string;
  nomorUrut: number;
  fotoUrl: string;
  namaKetua: string;
  namaWakilKetua: string;
  kelas: string;
  visi: string;
  misi: string;
  programKerja: string;
  motto: string;
  profilSingkat: string;
  status: 'aktif' | 'nonaktif';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EligibleVoterRecord {
  id: string;
  electionId: string;
  studentId: string;
  voterUid: string;
  nis: string;
  namaLengkap: string;
  kelas: string;
  tingkat: 'X' | 'XI' | 'XII';
  status: 'eligible' | 'revoked';
  createdAt?: Timestamp;
}

export interface VoterStatusRecord {
  id: string;
  electionId: string;
  voterUid: string;
  studentId: string;
  kelas: string;
  tingkat: 'X' | 'XI' | 'XII';
  hasVoted: boolean;
  receiptCode: string;
  votedAt?: Timestamp;
}

export interface ElectionResultRecord {
  id: string;
  electionId: string;
  totalRegistered: number;
  totalVotes: number;
  totalValidVotes: number;
  totalInvalidVotes: number;
  candidateTotals: Record<string, number>;
  verifiedByName: string;
  verifiedByUid: string;
  published: boolean;
  computedAt?: Timestamp;
}

export interface AnnouncementRecord {
  id: string;
  electionId: string;
  judul: string;
  isi: string;
  kategori: AnnouncementCategory;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  target: string;
  detail: string;
  createdAt?: Timestamp;
}

export interface SchoolSettingsRecord {
  id: string;
  namaSekolah: string;
  namaAplikasi: string;
  alamat: string;
  tahunAjaran: string;
  kepalaSekolah: string;
  ketuaPanitia: string;
  namaPengawas: string;
  logoUrl: string;
  updatedAt?: Timestamp;
}

export function inferTingkatFromKelas(kelas: string): 'X' | 'XI' | 'XII' {
  const upper = kelas.trim().toUpperCase();
  if (upper.startsWith('XII')) return 'XII';
  if (upper.startsWith('XI')) return 'XI';
  return 'X';
}

export function sanitizeId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
}

export function generateSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return sanitizeId(`${prefix}_${rand}`).slice(0, 64);
}

export function generateReceiptCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = () => {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return chars[arr[0] % chars.length];
    }
    return chars[Math.floor(Math.random() * chars.length)];
  };
  const part = () => Array.from({ length: 4 }, pick).join('');
  return `LQBS-${part()}-${part()}`;
}

export function formatIndonesianDateTime(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '-';
  return ts.toDate().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatScheduleLabel(election: ElectionRecord): string {
  return `${election.tanggalMulai} ${election.jamMulai} — ${election.tanggalSelesai} ${election.jamSelesai} WIB`;
}

export function isStudentEligibleForElection(
  student: StudentRecord | null,
  election: ElectionRecord | null
): boolean {
  if (!student || !election) return false;
  if (student.statusAkun !== 'aktif') return false;
  if (election.pesertaBerhak === 'semua_aktif') return true;
  return election.kelasDiikutsertakan.includes(student.kelas);
}
