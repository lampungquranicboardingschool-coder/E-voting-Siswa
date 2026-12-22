import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import {
  AnnouncementCategory,
  ElectionStatus,
  ElectionType,
  generateReceiptCode,
  generateSafeId,
  SCHOOL_LOGO_URL,
  type ElectionRecord,
  type StudentRecord,
  type UserProfile,
} from '../types/evoting';

/**
 * Mencatat aktivitas administratif ke audit_logs.
 * TIDAK PERNAH boleh menerima atau menyimpan pilihan kandidat pemilih.
 */
export async function logAudit(
  actor: UserProfile,
  action: string,
  target: string,
  detail: string
): Promise<void> {
  if (actor.role === 'student') return;
  const logId = generateSafeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      actorUid: actor.uid,
      actorName: actor.displayName.slice(0, 120),
      actorRole: actor.role.slice(0, 40),
      action: action.slice(0, 120),
      target: target.slice(0, 180),
      detail: detail.slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Gagal menulis audit log:', error);
  }
}

/**
 * Memastikan dokumen eligible_voters/{electionId}_{uid} terdaftar sebelum suara dikirim.
 */
export async function ensureSelfEligibility(
  election: ElectionRecord,
  student: StudentRecord,
  uid: string
): Promise<string> {
  const eligibilityId = `${election.id}_${uid}`;
  const eligRef = doc(db, 'eligible_voters', eligibilityId);
  try {
    const existing = await getDoc(eligRef);
    if (existing.exists()) {
      const data = existing.data();
      if (data.status !== 'eligible') {
        throw new Error('Status kelayakan Anda telah dicabut oleh panitia.');
      }
      return eligibilityId;
    }

    await setDoc(eligRef, {
      electionId: election.id,
      studentId: student.id,
      voterUid: uid,
      nis: student.nis.slice(0, 32),
      namaLengkap: student.namaLengkap.slice(0, 140),
      kelas: student.kelas.slice(0, 40),
      tingkat: student.tingkat,
      status: 'eligible',
      createdAt: serverTimestamp(),
    });
    return eligibilityId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('dicabut')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `eligible_voters/${eligibilityId}`);
  }
}

export interface CastBallotResult {
  receiptCode: string;
}

/**
 * TRANSAKSI ATOMIK SATU SISWA SATU SUARA DENGAN KERAHASIAAN PILIHAN.
 *
 * Memisahkan secara permanen:
 * 1) voter_status/{electionId}_{uid}  -> status sudah memilih + kode bukti (TANPA candidateId / voteId)
 * 2) vote_locks/{electionId}_{uid}    -> kunci atomik sekali tulis yang allow read: if false
 * 3) votes/{randomBallotId}           -> suara anonim (TANPA nama, NIS, email, uid, maupun receiptCode)
 */
export async function castBallotAtomic(params: {
  election: ElectionRecord;
  student: StudentRecord;
  voterUid: string;
  candidateId: string;
}): Promise<CastBallotResult> {
  const { election, student, voterUid, candidateId } = params;

  if (election.status !== ElectionStatus.BERLANGSUNG) {
    throw new Error('Pemilihan saat ini tidak sedang berlangsung.');
  }

  // Pastikan kelayakan sudah terdaftar sebelum transaksi dimulai
  await ensureSelfEligibility(election, student, voterUid);

  const lockId = `${election.id}_${voterUid}`;
  const randomBallotId = generateSafeId('blt');
  const receiptCode = generateReceiptCode();

  const statusRef = doc(db, 'voter_status', lockId);
  const lockRef = doc(db, 'vote_locks', lockId);
  const voteRef = doc(db, 'votes', randomBallotId);
  const electionRef = doc(db, 'elections', election.id);
  const candidateRef = doc(db, 'candidates', candidateId);

  try {
    await runTransaction(db, async (tx) => {
      const [electionSnap, candidateSnap, statusSnap] = await Promise.all([
        tx.get(electionRef),
        tx.get(candidateRef),
        tx.get(statusRef),
      ]);

      if (!electionSnap.exists() || electionSnap.data().status !== ElectionStatus.BERLANGSUNG) {
        throw new Error('Pemungutan suara sudah ditutup atau belum dibuka.');
      }
      if (
        !candidateSnap.exists() ||
        candidateSnap.data().electionId !== election.id ||
        candidateSnap.data().status !== 'aktif'
      ) {
        throw new Error('Kandidat yang dipilih tidak aktif atau tidak ditemukan.');
      }
      if (statusSnap.exists()) {
        throw new Error('Anda sudah menggunakan hak pilih dalam pemilihan ini.');
      }

      // 1. Catat status sudah memilih TANPA pilihan kandidat
      tx.set(statusRef, {
        electionId: election.id,
        voterUid,
        studentId: student.id,
        kelas: student.kelas.slice(0, 40),
        tingkat: student.tingkat,
        hasVoted: true,
        receiptCode,
        votedAt: serverTimestamp(),
      });

      // 2. Kunci atomik tak terbaca untuk menjamin rasio tepat 1 pemilih : 1 suara
      tx.set(lockRef, {
        electionId: election.id,
        voteId: randomBallotId,
        createdAt: serverTimestamp(),
      });

      // 3. Simpan surat suara anonim tanpa identitas pribadi
      tx.set(voteRef, {
        electionId: election.id,
        candidateId,
        isValid: true,
        createdAt: serverTimestamp(),
      });
    });

    return { receiptCode };
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('sudah menggunakan hak pilih') ||
      error.message.includes('sudah ditutup') ||
      error.message.includes('tidak aktif')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `votes/${randomBallotId}`);
  }
}

/**
 * Menghitung perolehan suara LANGSUNG dari koleksi anonim `votes`
 * dan menyimpannya ke `election_results/{electionId}`.
 */
export async function computeAndSaveElectionResult(params: {
  election: ElectionRecord;
  actor: UserProfile;
  totalRegistered: number;
  publish: boolean;
}): Promise<{
  totalVotes: number;
  totalValidVotes: number;
  totalInvalidVotes: number;
  candidateTotals: Record<string, number>;
}> {
  const { election, actor, totalRegistered, publish } = params;
  try {
    const q = query(
      collection(db, 'votes'),
      where('electionId', '==', election.id),
      limit(1000)
    );
    const snap = await getDocs(q);

    const candidateTotals: Record<string, number> = {};
    let totalVotes = 0;
    let totalValidVotes = 0;
    let totalInvalidVotes = 0;

    snap.forEach((docSnap) => {
      const data = docSnap.data();
      totalVotes += 1;
      if (data.isValid) {
        totalValidVotes += 1;
        const cid = String(data.candidateId || '');
        if (cid) {
          candidateTotals[cid] = (candidateTotals[cid] || 0) + 1;
        }
      } else {
        totalInvalidVotes += 1;
      }
    });

    await setDoc(doc(db, 'election_results', election.id), {
      electionId: election.id,
      totalRegistered,
      totalVotes,
      totalValidVotes,
      totalInvalidVotes,
      candidateTotals,
      verifiedByName: actor.displayName.slice(0, 120),
      verifiedByUid: actor.uid,
      published: publish,
      computedAt: serverTimestamp(),
    });

    await logAudit(
      actor,
      publish ? 'Publikasi Hasil Resmi' : 'Verifikasi Hitung Suara',
      election.namaKegiatan,
      `Dihitung langsung dari ${totalVotes} surat suara anonim (${totalValidVotes} sah, ${totalInvalidVotes} tidak sah).`
    );

    return { totalVotes, totalValidVotes, totalInvalidVotes, candidateTotals };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `election_results/${election.id}`);
  }
}

/**
 * Unggah foto kandidat ke Firebase Storage.
 */
export async function uploadCandidatePhoto(
  file: File,
  electionId: string
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, atau WEBP).');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 2 MB.');
  }
  const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
  const filePath = `candidates/${electionId}/${generateSafeId('foto')}.${ext}`;
  const storageRef = ref(storage, filePath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

/**
 * Mengisi data dummy awal (maksimal 10 dokumen sekaligus, dipicu tombol eksplisit Super Admin).
 */
export async function seedInitialDemoData(actor: UserProfile): Promise<void> {
  const settingsRef = doc(db, 'school_settings', 'main');
  const existingSettings = await getDoc(settingsRef);
  if (existingSettings.exists() && (await getDocs(query(collection(db, 'elections'), limit(1)))).size > 0) {
    throw new Error('Data awal sekolah dan pemilihan sudah tersedia.');
  }

  const batch = writeBatch(db);
  const electionId = 'pemilihan_osis_2026';

  batch.set(settingsRef, {
    namaSekolah: "SMK IT Lampung Qur'anic Bilingual School",
    namaAplikasi: 'E-VOTING LQBS',
    alamat: 'Jl. Soekarno Hatta, Bandar Lampung, Lampung',
    tahunAjaran: '2026/2027',
    kepalaSekolah: 'Ust. H. Ahmad Fauzan, M.Pd.',
    ketuaPanitia: 'Ust. Muhammad Rizky, S.Kom.',
    namaPengawas: 'Usth. Siti Rahmawati, S.Pd.',
    logoUrl: SCHOOL_LOGO_URL,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'elections', electionId), {
    namaKegiatan: 'Pemilihan Ketua & Wakil Ketua OSIS 2026/2027',
    deskripsi:
      'Pemilihan resmi pengurus inti OSIS SMK IT Lampung Qur\'anic Bilingual School periode 2026/2027 secara jujur, adil, langsung, umum, bebas, dan rahasia.',
    jenisPemilihan: ElectionType.OSIS,
    tanggalMulai: '2026-12-21',
    jamMulai: '07:30',
    tanggalSelesai: '2026-12-22',
    jamSelesai: '15:00',
    pesertaBerhak: 'semua_aktif',
    kelasDiikutsertakan: [],
    status: ElectionStatus.BERLANGSUNG,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const sampleCandidates = [
    {
      id: 'kandidat_osis_1',
      nomorUrut: 1,
      namaKetua: 'Muhammad Fatih Al-Ghifari',
      namaWakilKetua: 'Aisyah Nur Azzahra',
      kelas: 'XI RPL 1 / XI TKJ 1',
      motto: 'Berakhlak Qur\'ani, Unggul Teknologi, Melayani Sepenuh Hati',
      visi: 'Mewujudkan OSIS SMK IT LQBS yang berlandaskan nilai Al-Qur\'an, adaptif terhadap teknologi, serta menjadi wadah aspirasi aktif seluruh siswa.',
      misi: '1. Menguatkan program tahfidz & literasi dwibahasa bersama.\n2. Menyelenggarakan kelas berbagi coding, desain, dan multimedia.\n3. Membuka kanal aspirasi siswa yang transparan setiap bulan.',
      programKerja: '• LQBS Tech & Qur\'an Expo\n• English & Arabic Friday Challenge\n• Kotak Aspirasi Digital\n• Bakti Sosial Santri & Lingkungan',
      profilSingkat: 'Aktif dalam komunitas pemrograman sekolah dan pembina harian halaqah tahfidz angkatan XI.',
    },
    {
      id: 'kandidat_osis_2',
      nomorUrut: 2,
      namaKetua: 'Raka Pratama Hidayat',
      namaWakilKetua: 'Nabila Khairunnisa',
      kelas: 'XI RPL 2 / X RPL 1',
      motto: 'Sinergi Karya, Disiplin Budaya, Prestasi Tanpa Batas',
      visi: 'Menjadikan OSIS sebagai motor penggerak prestasi akademik, keahlian vokasi IT, dan solidaritas antar-angkatan di LQBS.',
      misi: '1. Memperluas jejaring kompetisi IT dan bahasa tingkat nasional.\n2. Mengoptimalkan kegiatan ekstrakurikuler yang terukur dan produktif.\n3. Membangun lingkungan sekolah yang bersih, ramah, dan bebas perundungan.',
      programKerja: '• Liga Proyek RPL & TKJ\n• Pekan Olahraga & Seni Islami (PORSI)\n• Program Mentor Kakak Asuh\n• Gerakan Kampus Hijau LQBS',
      profilSingkat: 'Ketua tim robotika sekolah dan juara harapan lomba debat bahasa Inggris tingkat provinsi.',
    },
    {
      id: 'kandidat_osis_3',
      nomorUrut: 3,
      namaKetua: 'Daffa Maulana Yusuf',
      namaWakilKetua: 'Zahra Salsabila Putri',
      kelas: 'XI TKJ 1 / XI RPL 1',
      motto: 'Inovasi Bersama, Amanah Berkarya, Inspirasi untuk Sekolah',
      visi: 'Menciptakan OSIS yang inklusif, inovatif, dan responsif untuk menumbuhkan jiwa kepemimpinan islami di era digital.',
      misi: '1. Menghidupkan media informasi sekolah yang kreatif dan edukatif.\n2. Mengembangkan kewirausahaan muda berbasis produk digital siswa.\n3. Mempererat ukhuwah melalui kajian rutin dan kegiatan sosial.',
      programKerja: '• LQBS Digital Studio & Podcast\n• Market Day & Startup Siswa\n• Kajian Pemuda Inspiratif\n• Klinik Servis Laptop & Jaringan',
      profilSingkat: 'Penggerak tim dokumentasi sekolah dan koordinator kegiatan sosial remaja masjid LQBS.',
    },
  ];

  for (const c of sampleCandidates) {
    batch.set(doc(db, 'candidates', c.id), {
      electionId,
      nomorUrut: c.nomorUrut,
      fotoUrl: '',
      namaKetua: c.namaKetua,
      namaWakilKetua: c.namaWakilKetua,
      kelas: c.kelas,
      visi: c.visi,
      misi: c.misi,
      programKerja: c.programKerja,
      motto: c.motto,
      profilSingkat: c.profilSingkat,
      status: 'aktif',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleStudents = [
    { id: 'st_2401001', nis: '2401001', nisn: '0081234001', namaLengkap: 'Ahmad Zaki Ramadhan', jenisKelamin: 'L', kelas: 'X RPL 1', tingkat: 'X', tahunMasuk: '2024', username: 'zaki.ramadhan', email: 'zaki.dummy@lqbs.sch.id' },
    { id: 'st_2401002', nis: '2401002', nisn: '0081234002', namaLengkap: 'Salma Aulia Rahmah', jenisKelamin: 'P', kelas: 'X RPL 2', tingkat: 'X', tahunMasuk: '2024', username: 'salma.aulia', email: 'salma.dummy@lqbs.sch.id' },
    { id: 'st_2301003', nis: '2301003', nisn: '0071234003', namaLengkap: 'Fajar Nugroho Putra', jenisKelamin: 'L', kelas: 'XI RPL 1', tingkat: 'XI', tahunMasuk: '2023', username: 'fajar.nugroho', email: 'fajar.dummy@lqbs.sch.id' },
    { id: 'st_2201004', nis: '2201004', nisn: '0061234004', namaLengkap: 'Hana Mariam Shafira', jenisKelamin: 'P', kelas: 'XII TKJ 1', tingkat: 'XII', tahunMasuk: '2022', username: 'hana.mariam', email: 'hana.dummy@lqbs.sch.id' },
  ];

  for (const s of sampleStudents) {
    batch.set(doc(db, 'students', s.id), {
      nis: s.nis,
      nisn: s.nisn,
      namaLengkap: s.namaLengkap,
      jenisKelamin: s.jenisKelamin,
      kelas: s.kelas,
      tingkat: s.tingkat,
      tahunMasuk: s.tahunMasuk,
      username: s.username,
      email: s.email,
      statusAkun: 'aktif',
      linkedUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'announcements', 'ann_awal_osis'), {
    electionId,
    judul: 'Pemungutan Suara OSIS 2026/2027 Resmi Dibuka',
    isi: 'Assalamu\'alaikum warahmatullahi wabarakatuh. Seluruh siswa aktif SMK IT LQBS dipersilakan menggunakan hak pilih satu kali dengan jujur dan bertanggung jawab. Kerahasiaan pilihan Anda dijamin sepenuhnya oleh sistem.',
    kategori: AnnouncementCategory.BERLANGSUNG,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });

  // Total 1 + 1 + 3 + 4 + 1 = 10 dokumen (sesuai batas efisiensi kuota)
  await batch.commit();
  await logAudit(
    actor,
    'Inisialisasi Data Dummy',
    'Sistem E-VOTING LQBS',
    'Memuat pengaturan sekolah, 1 pemilihan OSIS, 3 kandidat, 4 siswa dummy, dan 1 pengumuman.'
  );
}
