# 🎮 STRUKTUR FOLDER — Tutorial Video: Memory Game Website

> Dokumen ini menjelaskan struktur folder yang **simpel dan fokus** untuk membangun
> Memory Game dari nol dalam format video tutorial.
> Dipisah antara **Frontend**, **Backend (API)**, dan **Database**.

---

## 📐 GAMBARAN ARSITEKTUR PROYEK

```
memory-game-tutorial/
│
├── 📁 app/            ← Halaman & API Routes (Next.js)
├── 📁 components/     ← Komponen UI yang dapat dipakai ulang
├── 📁 hooks/          ← Custom React Hooks
├── 📁 lib/            ← Koneksi database & logika bisnis
├── 📁 sql/            ← File SQL untuk setup database
└── 📁 public/         ← Aset statis (gambar, suara)
```

**Stack Teknologi:**

| Lapisan   | Teknologi               | Keterangan                           |
|-----------|-------------------------|--------------------------------------|
| Frontend  | Next.js 14 + TypeScript | Framework React dengan App Router    |
| Styling   | Tailwind CSS + shadcn/ui | Komponen UI siap pakai              |
| Backend   | Next.js API Routes      | Endpoint server (berjalan di Next.js)|
| Database  | Supabase (PostgreSQL)   | Database + Realtime subscription     |

---

## 🗂️ STRUKTUR LENGKAP DENGAN PENJELASAN

```
memory-game-tutorial/
│
├── 📄 package.json              ← Daftar dependensi npm
├── 📄 tsconfig.json             ← Konfigurasi TypeScript
├── 📄 next.config.mjs           ← Konfigurasi Next.js
├── 📄 .env.local                ← URL & Key Supabase (rahasia!)
│
│
│━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│  🖥️  FRONTEND — Tampilan yang dilihat pengguna
│━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│
├── 📁 app/
│   ├── 📄 layout.tsx                ← Layout utama: font, provider global
│   ├── 📄 globals.css               ← CSS global & variabel warna/tema
│   ├── 📄 page.tsx                  ← Halaman beranda / landing page
│   │
│   ├── 📁 login/
│   │   └── 📄 page.tsx              ← Halaman input nama & pilih avatar
│   │
│   ├── 📁 join/
│   │   └── 📄 page.tsx              ← Halaman input kode ruangan
│   │
│   ├── 📁 select-quiz/
│   │   └── 📄 page.tsx              ← Halaman pilih paket kuis
│   │
│   ├── 📁 quiz-settings/
│   │   └── 📄 page.tsx              ← Halaman pengaturan game (HOST)
│   │                                   (atur waktu, jumlah soal, dll)
│   │
│   ├── 📁 host/
│   │   ├── 📁 [roomCode]/
│   │   │   └── 📄 page.tsx          ← Layar HOST saat game berjalan
│   │   │                               (lihat skor semua pemain)
│   │   └── 📁 leaderboard/
│   │       └── 📄 page.tsx          ← Papan skor akhir setelah game
│   │
│   └── 📁 player/
│       └── 📁 [roomCode]/
│           └── 📄 page.tsx          ← Layar PLAYER saat game berjalan
│                                       (main flip kartu di sini)
│
│
├── 📁 components/                     ← Dikelompokkan per fungsi
│   │
│   ├── 📁 ui/                       ← Komponen dasar shadcn/ui
│   │   ├── 📄 button.tsx            ← Komponen tombol
│   │   ├── 📄 dialog.tsx            ← Komponen dialog/modal
│   │   ├── 📄 input.tsx             ← Komponen input teks
│   │   └── 📄 ...                   ← Komponen lainnya
│   │
│   ├── 📁 game/                     ← 🔑 INTI GAME
│   │   ├── 📄 memory-game.tsx       ← Papan kartu flip & match
│   │   └── 📄 countdown-timer.tsx   ← Timer hitung mundur per soal
│   │
│   ├── 📁 layout/                   ← Kerangka halaman (judul, logo sudut, back)
│   ├── 📁 providers/                ← Wrapper global (RTL, i18n, server time)
│   ├── 📁 guards/                   ← Proteksi halaman & fullscreen
│   ├── 📁 player/                   ← Tampilan data pemain (nama, avatar, grid skor)
│   ├── 📁 join/                     ← Alur masuk (avatar-selector, qr-scanner)
│   ├── 📁 branding/                 ← Logo GameForSmart & Memory Quiz
│   ├── 📁 feedback/                 ← Notifikasi (toast, game notification)
│   └── 📁 home/                     ← Khusus halaman utama
│
│
├── 📁 hooks/                        ← Custom React Hooks
│   ├── 📄 use-room.ts               ← Hook manajemen ruangan
│   ├── 📄 use-quiz.ts               ← Hook logika kuis & soal
│   ├── 📄 use-audio.ts              ← Hook efek suara game
│   └── 📄 use-mobile.ts             ← Hook deteksi perangkat mobile
│
│
│━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│  ⚙️  BACKEND — Logika server & API
│━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│
├── 📁 app/api/
│   ├── 📁 rooms/
│   │   └── 📄 route.ts              ← POST: buat ruangan baru
│   │                                   GET: ambil info ruangan
│   ├── 📁 game/
│   │   └── 📄 route.ts              ← POST: mulai/berhenti game
│   │                                   PUT: pindah ke soal berikutnya
│   ├── 📁 quiz/
│   │   └── 📄 route.ts              ← GET: ambil soal untuk satu paket
│   └── 📁 quizzes/
│       └── 📄 route.ts              ← GET: daftar semua paket kuis
│
│
├── 📁 lib/
│   ├── 📄 supabase.ts               ← 🔑 Koneksi ke Supabase (client & server)
│   ├── 📄 supabase-room-manager.ts  ← 🔑 Semua operasi ruangan di database
│   ├── 📄 supabase-players.ts       ← 🔑 Semua operasi data pemain di database
│   ├── 📄 room-manager.ts           ← Logika bisnis ruangan (generate kode)
│   ├── 📄 quiz-memory-flow.ts       ← Alur logika game memory
│   ├── 📄 score-update-queue.ts     ← Antrian update skor (agar tidak konflik)
│   └── 📄 timer-utils.ts            ← Utilitas timer & sinkronisasi waktu
│
│
│━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│  🗄️  DATABASE — Supabase & SQL
│━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
│
├── 📁 sql/
│   ├── 📄 01_create_tables.sql      ← Langkah 1: Buat semua tabel
│   ├── 📄 02_seed_data.sql          ← Langkah 2: Isi data soal kuis
│   └── 📄 03_sample_queries.sql     ← Contoh query yang berguna
│
├── 📄 supabase_players_setup.sql    ← Setup tabel & aturan akses pemain
└── 📄 supabase_rpc.sql              ← Fungsi RPC: update skor secara atomik
│
│
└── 📁 public/                       ← Aset statis
    ├── 📁 sounds/                   ← Efek suara game
    │   ├── 📄 correct.mp3           ← Suara saat kartu cocok
    │   ├── 📄 wrong.mp3             ← Suara saat kartu tidak cocok
    │   └── 📄 win.mp3               ← Suara saat menang
    └── 📁 images/                   ← Gambar & ikon
```

---

## 🗄️ TABEL-TABEL DATABASE

```
┌─────────────────────────────────────────────────────────────┐
│  TABEL            │  KEGUNAAN                               │
├─────────────────────────────────────────────────────────────┤
│  quizzes          │  Paket kuis (judul, deskripsi)          │
│  quiz_questions   │  Soal-soal di setiap paket kuis         │
│  rooms            │  Ruangan game yang aktif (kode, status) │
│  players          │  Daftar pemain + skor di setiap ruangan │
└─────────────────────────────────────────────────────────────┘

Fitur Supabase yang dipakai:
  ✅ Realtime Subscriptions  → Skor & status update otomatis ke semua layar
  ✅ Row Level Security (RLS) → Keamanan data dasar
  ✅ RPC Functions           → Update skor tanpa konflik
```

---

## 🎬 URUTAN EPISODE VIDEO TUTORIAL

### EPISODE 1 — Setup Proyek & Database
```
1. Buat proyek Next.js baru
   npx create-next-app@latest memory-game --typescript --tailwind

2. Install shadcn/ui
   npx shadcn@latest init

3. Buat proyek di Supabase → supabase.com

4. Jalankan SQL di Supabase SQL Editor:
   → sql/01_create_tables.sql      (buat tabel)
   → sql/02_seed_data.sql          (isi data soal)
   → supabase_players_setup.sql    (setup pemain)
   → supabase_rpc.sql              (fungsi RPC)

5. Isi .env.local:
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
```

### EPISODE 2 — Koneksi Database & Data Soal
```
File yang dibuat:
  → lib/supabase.ts            (koneksi Supabase)
  → app/api/quizzes/route.ts   (ambil daftar kuis)
  → app/api/quiz/route.ts      (ambil soal kuis)
  → app/select-quiz/page.tsx   (tampilkan pilihan kuis)
```

### EPISODE 3 — Login & Profil Pemain
```
File yang dibuat:
  → app/login/page.tsx              (form nama & avatar)
  → components/join/avatar-selector.tsx  (pilih avatar)
  → app/join/page.tsx               (input kode ruangan)
  → components/join/qr-scanner.tsx       (scan QR untuk join)
```

### EPISODE 4 — Manajemen Ruangan (Host)
```
File yang dibuat:
  → lib/room-manager.ts              (generate kode ruangan)
  → lib/supabase-room-manager.ts     (CRUD ruangan di DB)
  → app/api/rooms/route.ts           (API endpoint ruangan)
  → hooks/use-room.ts                (React hook)
  → app/quiz-settings/page.tsx       (pengaturan game)
```

### EPISODE 5 — Komponen Memory Game (INTI)
```
File utama: components/game/memory-game.tsx

Logika yang dijelaskan:
  ✅ Render grid kartu (4x4 atau sesuai jumlah soal)
  ✅ Animasi flip kartu (CSS transform rotateY)
  ✅ Logika cocokkan dua kartu
  ✅ Hitung skor saat kartu cocok
  ✅ Timer countdown per soal
  ✅ Kirim skor ke database

File pendukung:
  → components/game/countdown-timer.tsx   (timer visual)
  → hooks/use-audio.ts               (efek suara)
  → lib/score-update-queue.ts        (antrian update skor)
  → lib/timer-utils.ts               (utilitas waktu)
```

### EPISODE 6 — Layar Host & Player (Realtime)
```
Layar HOST (pengendali game):
  → app/host/[roomCode]/page.tsx
     - Lihat daftar semua pemain
     - Tombol mulai, next soal, berhenti
     - Skor semua pemain terupdate realtime

Layar PLAYER (peserta):
  → app/player/[roomCode]/page.tsx
     - Papan kartu memory untuk dimainkan
     - Skor diri sendiri

Realtime Supabase:
  → lib/supabase-players.ts       (subscribe perubahan skor)
  → components/player/virtualized-player-grid.tsx (tampilan skor)
```

### EPISODE 7 — API Game & Papan Skor Akhir
```
File yang dibuat:
  → app/api/game/route.ts            (kontrol mulai/next/stop)
  → lib/quiz-memory-flow.ts          (alur logika game)
  → hooks/use-quiz.ts                (hook soal & state game)
  → app/host/leaderboard/page.tsx    (papan skor akhir)
```

---

## ⚙️ CARA KERJA GAME (ALUR DATA)

```
[HOST] Pilih Kuis → Atur Pengaturan
           ↓
[SISTEM] Buat Ruangan → Generate Kode (mis: "GAME-3X2B")
         Simpan ke tabel `rooms`
           ↓
[PLAYER] Input Kode / Scan QR → Ketik Nama & Pilih Avatar
         Ditambahkan ke tabel `players`
           ↓
[HOST] Klik "Mulai Game"
         Update status `rooms` → "playing"
           ↓
[SUPABASE REALTIME] Broadcast ke semua Player
         Semua layar Player menampilkan soal serentak
           ↓
[PLAYER] Membalik kartu → cocokkan pasangan
         Tiap pasangan cocok → kirim skor ke `players`
           ↓
[SUPABASE REALTIME] Skor terupdate langsung di layar HOST
           ↓
[HOST] Klik "Soal Berikutnya" → ulangi dari atas
           ↓
[HOST] Klik "Selesai" → Tampilkan Leaderboard
```

---

## 📝 ISI FILE `.env.local`

```bash
# Dari dashboard Supabase → Settings → API
NEXT_PUBLIC_SUPABASE_URL=https://XXXX.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
```

---

## 🔗 REFERENSI TEKNOLOGI

| Teknologi    | Dokumentasi                        |
|--------------|------------------------------------|
| Next.js 14   | https://nextjs.org/docs            |
| Supabase     | https://supabase.com/docs          |
| shadcn/ui    | https://ui.shadcn.com              |
| Tailwind CSS | https://tailwindcss.com/docs       |
| Framer Motion| https://www.framer.com/motion      |

---

*Terakhir diperbarui: Agustus 2026*
