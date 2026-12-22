import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Activity,
  Award,
  BarChart3,
  CalendarClock,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Shield,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SchoolLogo } from './components/ui/Primitives';
import {
  ROLE_LABELS,
  UserRole,
  type AnnouncementRecord,
  type CandidateRecord,
  type ElectionRecord,
  type NavPage,
  type SchoolSettingsRecord,
  type StudentRecord,
  type VoterStatusRecord,
} from './types/evoting';
import { LoginPage } from './pages/LoginPage';
import { DashboardOverview } from './pages/DashboardOverview';
import { StudentVotingPage } from './pages/StudentVotingPage';
import { StudentsPage } from './pages/StudentsPage';
import { CandidatesPage } from './pages/CandidatesPage';
import { ElectionsPage } from './pages/ElectionsPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { ResultsPage } from './pages/ResultsPage';
import { ReportsPage } from './pages/ReportsPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { UsersAuditPage } from './pages/UsersAuditPage';
import { SchoolSettingsPage } from './pages/SchoolSettingsPage';

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS],
  },
  {
    id: 'voting',
    label: 'Bilik Suara',
    icon: Vote,
    roles: [UserRole.STUDENT],
  },
  {
    id: 'students',
    label: 'Data Siswa',
    icon: Users,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS],
  },
  {
    id: 'candidates',
    label: 'Data Kandidat',
    icon: Award,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS],
  },
  {
    id: 'elections',
    label: 'Pengaturan Pemilihan',
    icon: CalendarClock,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA],
  },
  {
    id: 'monitoring',
    label: 'Monitoring Partisipasi',
    icon: Activity,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS],
  },
  {
    id: 'results',
    label: 'Hasil Pemilihan',
    icon: BarChart3,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS, UserRole.STUDENT],
  },
  {
    id: 'reports',
    label: 'Laporan & Berita Acara',
    icon: FileText,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS],
  },
  {
    id: 'announcements',
    label: 'Notifikasi',
    icon: Megaphone,
    roles: [UserRole.SUPER_ADMIN, UserRole.PANITIA, UserRole.PENGAWAS, UserRole.STUDENT],
  },
  {
    id: 'users',
    label: 'Pengguna & Audit',
    icon: Shield,
    roles: [UserRole.SUPER_ADMIN, UserRole.PENGAWAS],
  },
  {
    id: 'settings',
    label: 'Pengaturan Sekolah',
    icon: Settings,
    roles: [UserRole.SUPER_ADMIN],
  },
];

function WorkspaceShell() {
  const { profile, studentRecord, authReady, logout } = useAuth();
  const isStaff =
    profile?.role === UserRole.SUPER_ADMIN ||
    profile?.role === UserRole.PANITIA ||
    profile?.role === UserRole.PENGAWAS;

  const allowedNav = useMemo(
    () => (profile ? NAV_ITEMS.filter((item) => item.roles.includes(profile.role)) : []),
    [profile]
  );

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [elections, setElections] = useState<ElectionRecord[]>([]);
  const [activeElectionId, setActiveElectionId] = useState<string>('');
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [voterStatuses, setVoterStatuses] = useState<VoterStatusRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [settings, setSettings] = useState<SchoolSettingsRecord | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  // Set default landing page sesuai role
  useEffect(() => {
    if (!profile) return;
    if (profile.role === UserRole.STUDENT) {
      setActivePage('voting');
    } else if (!allowedNav.some((n) => n.id === activePage)) {
      setActivePage('dashboard');
    }
  }, [profile?.role]);

  const loadCoreData = useCallback(async () => {
    if (!authReady || !profile) return;
    setDataLoading(true);
    try {
      const [elSnap, candSnap, annSnap, setSnap] = await Promise.all([
        getDocs(query(collection(db, 'elections'), limit(50))),
        getDocs(query(collection(db, 'candidates'), limit(200))),
        getDocs(query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(50))),
        getDoc(doc(db, 'school_settings', 'main')),
      ]);

      const elList = elSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ElectionRecord, 'id'>),
      }));
      setElections(elList);
      setActiveElectionId((prev) =>
        prev && elList.some((e) => e.id === prev)
          ? prev
          : elList.find((e) => e.status === 'berlangsung')?.id || elList[0]?.id || ''
      );

      setCandidates(
        candSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CandidateRecord, 'id'>),
        }))
      );

      setAnnouncements(
        annSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AnnouncementRecord, 'id'>),
        }))
      );

      if (setSnap.exists()) {
        setSettings({
          id: setSnap.id,
          ...(setSnap.data() as Omit<SchoolSettingsRecord, 'id'>),
        });
      }

      if (isStaff) {
        const stSnap = await getDocs(query(collection(db, 'students'), limit(400)));
        setStudents(
          stSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StudentRecord, 'id'>),
          }))
        );
      } else {
        setStudents(studentRecord ? [studentRecord] : []);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'workspace-bootstrap');
    } finally {
      setDataLoading(false);
    }
  }, [authReady, profile, isStaff, studentRecord]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  // Real-time monitoring voter_status (hanya status sudah/belum memilih, TANPA pilihan kandidat)
  useEffect(() => {
    if (!authReady || !profile || !isStaff || !activeElectionId) {
      setVoterStatuses([]);
      return;
    }

    const q = query(
      collection(db, 'voter_status'),
      where('electionId', '==', activeElectionId),
      limit(500)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setVoterStatuses(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VoterStatusRecord, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'voter_status');
      }
    );
    return unsub;
  }, [authReady, profile, isStaff, activeElectionId]);

  const activeElection = useMemo(
    () => elections.find((e) => e.id === activeElectionId) || null,
    [elections, activeElectionId]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F6F8FB] gap-4">
        <SchoolLogo className="w-16 h-16" />
        <p className="text-sm font-medium text-[#5A6C80]">
          Menyiapkan E-VOTING LQBS...
        </p>
      </div>
    );
  }

  if (!profile) {
    return <LoginPage />;
  }

  const currentNavLabel =
    allowedNav.find((n) => n.id === activePage)?.label || 'E-VOTING LQBS';

  const navigate = (page: NavPage) => {
    setActivePage(page);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F6F8FB]">
      {/* Backdrop mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#001D3A]/50 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar Navigasi */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-[264px] bg-[#003366] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SchoolLogo className="w-10 h-10 p-0.5" />
            <div className="min-w-0">
              <p className="font-display font-extrabold text-sm tracking-tight truncate">
                E-VOTING LQBS
              </p>
              <p className="text-[11px] text-[#E5C168] truncate">
                SMK IT LQBS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white/15 text-white font-semibold'
                    : 'text-slate-200 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#E5C168]' : 'text-slate-300'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-white truncate">{profile.displayName}</p>
            <p className="text-[11px] text-[#E5C168] truncate">{ROLE_LABELS[profile.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#003366] hover:bg-slate-100 cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#003366] truncate">{currentNavLabel}</p>
              <p className="hidden sm:block text-[11px] text-[#5A6C80] truncate">
                {settings?.namaSekolah || "SMK IT Lampung Qur'anic Bilingual School"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs font-medium text-[#5A6C80]">
              {ROLE_LABELS[profile.role]}
            </span>
            <button
              type="button"
              onClick={() => navigate('announcements')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003366] bg-[#F6F8FB] border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <Megaphone className="w-3.5 h-3.5 text-[#C99020]" />
              <span className="tabular-nums">{announcements.length}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {dataLoading && elections.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-[#5A6C80]">
              Memuat data pemilihan dari Firebase Firestore...
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && isStaff && (
                <DashboardOverview
                  profile={profile}
                  elections={elections}
                  activeElection={activeElection}
                  onSelectElection={setActiveElectionId}
                  students={students}
                  candidates={candidates}
                  voterStatuses={voterStatuses}
                  announcements={announcements}
                  onRefresh={loadCoreData}
                />
              )}

              {activePage === 'voting' && (
                <StudentVotingPage
                  profile={profile}
                  studentRecord={studentRecord}
                  elections={elections}
                  activeElection={activeElection}
                  onSelectElection={setActiveElectionId}
                  candidates={candidates}
                  onRefresh={loadCoreData}
                  onGoToResults={() => navigate('results')}
                />
              )}

              {activePage === 'students' && isStaff && (
                <StudentsPage
                  profile={profile}
                  students={students}
                  activeElection={activeElection}
                  voterStatuses={voterStatuses}
                  onRefresh={loadCoreData}
                />
              )}

              {activePage === 'candidates' && isStaff && (
                <CandidatesPage
                  profile={profile}
                  elections={elections}
                  activeElection={activeElection}
                  onSelectElection={setActiveElectionId}
                  candidates={candidates}
                  onRefresh={loadCoreData}
                />
              )}

              {activePage === 'elections' &&
                (profile.role === UserRole.SUPER_ADMIN || profile.role === UserRole.PANITIA) && (
                  <ElectionsPage
                    profile={profile}
                    elections={elections}
                    candidates={candidates}
                    students={students}
                    onRefresh={loadCoreData}
                    onSelectElection={setActiveElectionId}
                  />
                )}

              {activePage === 'monitoring' && isStaff && (
                <MonitoringPage
                  elections={elections}
                  activeElection={activeElection}
                  onSelectElection={setActiveElectionId}
                  students={students}
                  voterStatuses={voterStatuses}
                />
              )}

              {activePage === 'results' && (
                <ResultsPage
                  profile={profile}
                  elections={elections}
                  activeElection={activeElection}
                  onSelectElection={setActiveElectionId}
                  candidates={candidates}
                  students={students}
                  onRefresh={loadCoreData}
                />
              )}

              {activePage === 'reports' && isStaff && (
                <ReportsPage
                  elections={elections}
                  activeElection={activeElection}
                  onSelectElection={setActiveElectionId}
                  candidates={candidates}
                  students={students}
                  voterStatuses={voterStatuses}
                  settings={settings}
                />
              )}

              {activePage === 'announcements' && (
                <AnnouncementsPage
                  profile={profile}
                  elections={elections}
                  announcements={announcements}
                  onRefresh={loadCoreData}
                />
              )}

              {activePage === 'users' &&
                (profile.role === UserRole.SUPER_ADMIN || profile.role === UserRole.PENGAWAS) && (
                  <UsersAuditPage profile={profile} />
                )}

              {activePage === 'settings' && profile.role === UserRole.SUPER_ADMIN && (
                <SchoolSettingsPage
                  profile={profile}
                  settings={settings}
                  elections={elections}
                  candidates={candidates}
                  students={students}
                  onRefresh={loadCoreData}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
