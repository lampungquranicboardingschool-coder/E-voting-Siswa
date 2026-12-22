import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  UserRole,
  type StudentRecord,
  type UserProfile,
} from '../types/evoting';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  studentRecord: StudentRecord | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  authNotice: string | null;
  emailNeedsVerification: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmailPassword: (email: string, password: string) => Promise<void>;
  registerWithEmailPassword: (displayName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  checkEmailVerification: () => Promise<void>;
  clearAuthFeedback: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function resolveStudentRecord(uid: string, email: string): Promise<StudentRecord | null> {
  // 1. Cari yang sudah terhubung ke UID ini
  try {
    const linkedQ = query(
      collection(db, 'students'),
      where('linkedUid', '==', uid),
      limit(1)
    );
    const linkedSnap = await getDocs(linkedQ);
    if (!linkedSnap.empty) {
      const d = linkedSnap.docs[0];
      return { id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) };
    }

    // 2. Jika belum terhubung, cocokkan berdasarkan email Google terverifikasi
    if (email) {
      const emailQ = query(
        collection(db, 'students'),
        where('email', '==', email),
        limit(1)
      );
      const emailSnap = await getDocs(emailQ);
      if (!emailSnap.empty) {
        const d = emailSnap.docs[0];
        const data = d.data() as Omit<StudentRecord, 'id'>;
        if (data.statusAkun === 'aktif' && data.linkedUid === '') {
          await updateDoc(doc(db, 'students', d.id), {
            linkedUid: uid,
            updatedAt: serverTimestamp(),
          });
          return { id: d.id, ...data, linkedUid: uid };
        }
        if (data.linkedUid === uid) {
          return { id: d.id, ...data };
        }
      }
    }
    return null;
  } catch (error) {
    console.warn('Pencarian profil siswa tertunda:', error);
    return null;
  }
}

async function ensureUserProfile(user: User): Promise<{
  profile: UserProfile;
  studentRecord: StudentRecord | null;
}> {
  const email = (user.email || '').trim().toLowerCase();
  const userRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
  }

  let student = await resolveStudentRecord(user.uid, email);

  if (snap.exists()) {
    const existing = snap.data() as UserProfile;
    // Sinkronkan identitas siswa apabila baru terhubung
    if (
      student &&
      (existing.studentId !== student.id ||
        existing.nis !== student.nis ||
        existing.kelas !== student.kelas)
    ) {
      await updateDoc(userRef, {
        studentId: student.id,
        nis: student.nis,
        kelas: student.kelas,
        updatedAt: serverTimestamp(),
      });
      return {
        profile: {
          ...existing,
          studentId: student.id,
          nis: student.nis,
          kelas: student.kelas,
        },
        studentRecord: student,
      };
    }
    return { profile: existing, studentRecord: student };
  }

  // Tentukan role secara aman (tidak pernah self-assigned admin kecuali email bootstrap atau staff_invites)
  let assignedRole: UserRole = UserRole.STUDENT;
  if (email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified) {
    assignedRole = UserRole.SUPER_ADMIN;
  } else if (email) {
    try {
      const inviteSnap = await getDoc(doc(db, 'staff_invites', email));
      if (inviteSnap.exists()) {
        const invitedRole = inviteSnap.data().role;
        if (
          invitedRole === UserRole.SUPER_ADMIN ||
          invitedRole === UserRole.PANITIA ||
          invitedRole === UserRole.PENGAWAS
        ) {
          assignedRole = invitedRole;
        }
      }
    } catch {
      // Tidak ada undangan staff, tetap sebagai student
    }
  }

  const displayName = (user.displayName || student?.namaLengkap || email.split('@')[0] || 'Pengguna').slice(0, 120);
  const newProfile: UserProfile = {
    uid: user.uid,
    email,
    displayName,
    role: assignedRole,
    studentId: student?.id || '',
    nis: student?.nis || '',
    kelas: student?.kelas || '',
    status: 'aktif',
  };

  try {
    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
  }

  return { profile: newProfile, studentRecord: student };
}

function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Metode login Email & Kata Sandi belum diaktifkan di Firebase Console. Buka Authentication → Sign-in method → aktifkan Email/Password.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi tidak sesuai. Pastikan akun sudah terdaftar.';
    case 'auth/email-already-in-use':
      return 'Email tersebut sudah terdaftar. Silakan langsung masuk menggunakan kata sandi Anda.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Silakan tunggu beberapa saat lalu coba kembali.';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai. Silakan coba kembali.';
    case 'auth/popup-blocked':
      return 'Popup login diblokir oleh peramban. Izinkan popup untuk situs ini.';
    default:
      return error instanceof Error ? error.message : 'Gagal melakukan autentikasi.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [studentRecord, setStudentRecord] = useState<StudentRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [emailNeedsVerification, setEmailNeedsVerification] = useState(false);

  const loadForUser = useCallback(async (user: User | null) => {
    setFirebaseUser(user);
    if (!user) {
      setProfile(null);
      setStudentRecord(null);
      setEmailNeedsVerification(false);
      setAuthReady(true);
      return;
    }

    // Aturan keamanan Firestore mewajibkan email_verified == true untuk pencocokan email/peran
    if (!user.emailVerified) {
      setProfile(null);
      setStudentRecord(null);
      setEmailNeedsVerification(true);
      setAuthReady(true);
      return;
    }

    setEmailNeedsVerification(false);
    try {
      const result = await ensureUserProfile(user);
      setProfile(result.profile);
      setStudentRecord(result.studentRecord);
      setAuthError(null);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memuat profil pengguna.';
      setAuthError(msg);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      void loadForUser(user);
    });
    return unsubscribe;
  }, [loadForUser]);

  const clearAuthFeedback = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const loginWithEmailPassword = useCallback(async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      if (!cred.user.emailVerified) {
        setEmailNeedsVerification(true);
        setAuthNotice(
          'Akun berhasil masuk, namun email Anda belum terverifikasi. Klik tautan verifikasi di kotak masuk email Anda untuk membuka dashboard.'
        );
      }
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const registerWithEmailPassword = useCallback(
    async (displayName: string, email: string, password: string) => {
      setSigningIn(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          email.trim().toLowerCase(),
          password
        );
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
        }
        await sendEmailVerification(cred.user);
        setEmailNeedsVerification(true);
        setAuthNotice(
          `Akun berhasil dibuat! Tautan verifikasi telah dikirim ke ${email.trim().toLowerCase()}. Setelah verifikasi, klik "Saya Sudah Verifikasi".`
        );
      } catch (error) {
        setAuthError(formatAuthError(error));
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    const clean = email.trim().toLowerCase();
    if (!clean) {
      setAuthError('Masukkan alamat email terlebih dahulu untuk mengatur ulang kata sandi.');
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, clean);
      setAuthNotice(`Tautan atur ulang kata sandi telah dikirim ke ${clean}.`);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice(`Email verifikasi berhasil dikirim ulang ke ${auth.currentUser.email}.`);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const checkEmailVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (auth.currentUser.emailVerified) {
        await loadForUser(auth.currentUser);
      } else {
        setAuthNotice(
          'Email masih belum terverifikasi. Pastikan Anda sudah mengeklik tautan di kotak masuk atau folder spam.'
        );
      }
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  }, [loadForUser]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setStudentRecord(null);
    setEmailNeedsVerification(false);
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadForUser(firebaseUser);
    }
  }, [firebaseUser, loadForUser]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        studentRecord,
        authReady,
        signingIn,
        authError,
        authNotice,
        emailNeedsVerification,
        loginWithGoogle,
        loginWithEmailPassword,
        registerWithEmailPassword,
        sendPasswordReset,
        resendVerificationEmail,
        checkEmailVerification,
        clearAuthFeedback,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  return ctx;
}
