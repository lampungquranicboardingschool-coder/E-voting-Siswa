import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Users,
  Vote,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SchoolLogo, ToastBanner } from '../components/ui/Primitives';

export function LoginPage() {
  const {
    firebaseUser,
    emailNeedsVerification,
    loginWithGoogle,
    loginWithEmailPassword,
    registerWithEmailPassword,
    sendPasswordReset,
    resendVerificationEmail,
    checkEmailVerification,
    clearAuthFeedback,
    logout,
    signingIn,
    authError,
    authNotice,
  } = useAuth();

  const [tab, setTab] = useState<'admin' | 'student'>('admin');
  const [adminMode, setAdminMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminMode === 'login') {
      await loginWithEmailPassword(email, password);
    } else {
      await registerWithEmailPassword(displayName, email, password);
    }
  };

  const switchTab = (next: 'admin' | 'student') => {
    setTab(next);
    clearAuthFeedback();
  };

  const switchAdminMode = (next: 'login' | 'register') => {
    setAdminMode(next);
    clearAuthFeedback();
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F6F8FB]">
      {/* Panel Kiri: Identitas Sekolah & Prinsip Keamanan */}
      <div className="lg:col-span-7 bg-islamic-grid text-white px-8 py-12 sm:px-14 sm:py-16 flex flex-col justify-between relative overflow-hidden">
        <div className="flex items-center gap-4">
          <SchoolLogo className="w-14 h-14 p-1 shadow-sm" />
          <div>
            <p className="font-display font-extrabold text-xl tracking-tight leading-tight">
              E-VOTING LQBS
            </p>
            <p className="text-xs sm:text-sm text-[#E5C168] font-medium">
              SMK IT Lampung Qur'anic Bilingual School
            </p>
          </div>
        </div>

        <div className="my-12 lg:my-0 max-w-xl">
          <p className="text-xs font-semibold tracking-wider text-[#E5C168] mb-3">
            Pemilihan Elektronik Resmi Sekolah
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.15] tracking-tight text-balance">
            Demokrasi Santri yang Aman, Rahasia, dan Transparan
          </h1>
          <p className="mt-5 text-sm sm:text-base text-slate-200 leading-relaxed max-w-lg">
            Platform resmi pemilihan Ketua &amp; Wakil Ketua OSIS, Ketua Angkatan,
            Duta Sekolah, dan perwakilan siswa berbasis Google Firebase dengan
            prinsip satu siswa satu suara.
          </p>

          <div className="mt-10 grid sm:grid-cols-3 gap-5 border-t border-white/15 pt-8">
            <div>
              <ShieldCheck className="w-5 h-5 text-[#E5C168] mb-2" />
              <p className="text-sm font-semibold">1 Siswa 1 Suara</p>
              <p className="text-xs text-slate-300 mt-1">
                Transaksi atomik database mencegah suara ganda secara mutlak.
              </p>
            </div>
            <div>
              <Lock className="w-5 h-5 text-[#E5C168] mb-2" />
              <p className="text-sm font-semibold">Kerahasiaan Terjaga</p>
              <p className="text-xs text-slate-300 mt-1">
                Identitas pemilih dipisahkan total dari dokumen pilihan suara.
              </p>
            </div>
            <div>
              <Vote className="w-5 h-5 text-[#E5C168] mb-2" />
              <p className="text-sm font-semibold">Rekap Otomatis</p>
              <p className="text-xs text-slate-300 mt-1">
                Berita acara PDF &amp; Excel dihitung langsung dari data suara sah.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300/80">
          © {new Date().getFullYear()} SMK IT Lampung Qur'anic Bilingual School · Hak akses terlindungi
        </p>
      </div>

      {/* Panel Kanan: Form Masuk */}
      <div className="lg:col-span-5 flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 sm:p-9">
          <div className="flex flex-col items-center text-center mb-6">
            <SchoolLogo className="w-18 h-18 mb-3" />
            <h2 className="text-2xl font-bold text-[#003366]">
              Masuk ke E-VOTING LQBS
            </h2>
          </div>

          {emailNeedsVerification && firebaseUser ? (
            /* Layar Verifikasi Email untuk login Email & Kata Sandi */
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 rounded-full bg-[#E6F4F5] text-[#0B7C82] flex items-center justify-center mx-auto">
                <MailCheck className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-[#003366]">
                Verifikasi Email Anda
              </h3>
              <p className="text-sm text-[#5A6C80] leading-relaxed">
                Demi keamanan hak akses admin dan panitia, buka tautan verifikasi
                yang dikirim ke{' '}
                <strong className="text-[#0F243C]">{firebaseUser.email}</strong>{' '}
                (periksa kotak masuk atau folder spam).
              </p>

              {authError && <ToastBanner tone="error" message={authError} />}
              {authNotice && <ToastBanner tone="info" message={authNotice} />}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void checkEmailVerification()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#003366] text-white text-sm font-semibold rounded-xl hover:bg-[#002347] cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${signingIn ? 'animate-spin' : ''}`} />
                Saya Sudah Verifikasi (Masuk Dashboard)
              </button>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void resendVerificationEmail()}
                  className="text-xs font-semibold text-[#0B7C82] hover:underline cursor-pointer disabled:opacity-60"
                >
                  Kirim Ulang Email Verifikasi
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Keluar
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Segmented Tab Admin/Petugas vs Siswa */}
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-6 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => switchTab('admin')}
                  className={`py-2.5 rounded-lg transition-colors cursor-pointer ${
                    tab === 'admin'
                      ? 'bg-white text-[#003366] shadow-xs'
                      : 'text-slate-600 hover:text-[#003366]'
                  }`}
                >
                  Admin / Petugas
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('student')}
                  className={`py-2.5 rounded-lg transition-colors cursor-pointer ${
                    tab === 'student'
                      ? 'bg-white text-[#003366] shadow-xs'
                      : 'text-slate-600 hover:text-[#003366]'
                  }`}
                >
                  Siswa / Pemilih
                </button>
              </div>

              {authError && (
                <div className="mb-4">
                  <ToastBanner tone="error" message={authError} />
                </div>
              )}
              {authNotice && (
                <div className="mb-4">
                  <ToastBanner tone="info" message={authNotice} />
                </div>
              )}

              {tab === 'admin' ? (
                <div className="space-y-4">
                  <p className="text-xs text-[#5A6C80] text-center">
                    {adminMode === 'login'
                      ? 'Masuk ke dashboard Super Admin, Panitia, atau Pengawas menggunakan email dan kata sandi.'
                      : 'Daftarkan akun email dan kata sandi resmi untuk pertama kali.'}
                  </p>

                  <form onSubmit={(e) => void handleAdminSubmit(e)} className="space-y-3.5">
                    {adminMode === 'register' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nama Lengkap
                        </label>
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Contoh: Admin LQBS"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="lampungquranicboardingschool@gmail.com"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Kata Sandi
                        </label>
                        {adminMode === 'login' && (
                          <button
                            type="button"
                            onClick={() => void sendPasswordReset(email)}
                            className="text-[11px] font-semibold text-[#0B7C82] hover:underline cursor-pointer"
                          >
                            Lupa kata sandi?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete={adminMode === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#003366]/20 focus:border-[#003366]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={signingIn}
                      className="w-full px-5 py-3 bg-[#003366] text-white text-sm font-semibold rounded-xl hover:bg-[#002347] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C99020] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {signingIn
                        ? 'Memproses...'
                        : adminMode === 'login'
                          ? 'Masuk Dashboard Admin'
                          : 'Daftar & Kirim Verifikasi'}
                    </button>
                  </form>

                  <div className="text-center text-xs text-[#5A6C80]">
                    {adminMode === 'login' ? (
                      <>
                        Belum punya kata sandi?{' '}
                        <button
                          type="button"
                          onClick={() => switchAdminMode('register')}
                          className="font-semibold text-[#003366] hover:underline cursor-pointer"
                        >
                          Daftar akun email
                        </button>
                      </>
                    ) : (
                      <>
                        Sudah memiliki akun?{' '}
                        <button
                          type="button"
                          onClick={() => switchAdminMode('login')}
                          className="font-semibold text-[#003366] hover:underline cursor-pointer"
                        >
                          Kembali ke masuk
                        </button>
                      </>
                    )}
                  </div>

                  <div className="relative py-2">
                    <div className="border-t border-slate-200" />
                    <span className="bg-white px-2.5 text-[11px] text-slate-400 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                      atau
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void loginWithGoogle()}
                    disabled={signingIn}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 bg-white border border-slate-300 text-[#0F243C] text-xs font-semibold rounded-xl hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    Masuk dengan Akun Google (Opsional)
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-[#5A6C80] text-center leading-relaxed">
                    Siswa dapat masuk menggunakan akun Google yang terdaftar pada data
                    pemilih sekolah untuk menuju bilik suara.
                  </p>

                  <button
                    type="button"
                    onClick={() => void loginWithGoogle()}
                    disabled={signingIn}
                    className="w-full flex items-center justify-center gap-3 px-5 py-3.5 bg-[#003366] text-white text-sm font-semibold rounded-xl hover:bg-[#002347] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C99020] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#FFFFFF"
                        d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.96 2.34-2.05 3.06v2.54h3.31c1.94-1.78 3.05-4.4 3.05-7.53 0-.27-.02-.54-.06-.8z"
                      />
                      <path
                        fill="#E5C168"
                        d="M12.17 22c2.77 0 5.1-.92 6.8-2.49l-3.31-2.54c-.92.62-2.1.99-3.49.99-2.68 0-4.96-1.81-5.77-4.25H2.98v2.67A10.25 10.25 0 0012.17 22z"
                      />
                      <path
                        fill="#A7F3D0"
                        d="M6.4 13.71a6.16 6.16 0 010-3.92V7.12H2.98a10.26 10.26 0 000 9.26l3.42-2.67z"
                      />
                      <path
                        fill="#CBD5E1"
                        d="M12.17 5.54c1.51 0 2.86.52 3.92 1.54l2.94-2.94C17.26 2.48 14.94 1.5 12.17 1.5a10.25 10.25 0 00-9.19 5.62l3.42 2.67c.81-2.44 3.09-4.25 5.77-4.25z"
                      />
                    </svg>
                    {signingIn ? 'Menghubungkan...' : 'Masuk Siswa dengan Google'}
                  </button>
                </div>
              )}

              <div className="mt-6 pt-5 border-t border-slate-200 space-y-2.5 text-xs text-[#5A6C80]">
                <div className="flex items-start gap-2.5">
                  <Users className="w-4 h-4 text-[#0B7C82] mt-0.5 shrink-0" />
                  <p>
                    <span className="font-semibold text-[#0F243C]">Hak Akses Otomatis:</span>{' '}
                    Peran Super Admin, Panitia, Pengawas, dan Siswa ditentukan aman di sisi
                    server sesuai email terverifikasi.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#C99020] mt-0.5 shrink-0" />
                  <p>
                    <span className="font-semibold text-[#0F243C]">Jaminan Rahasia:</span>{' '}
                    Pilihan siswa tidak disimpan pada riwayat akun maupun dashboard admin.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
