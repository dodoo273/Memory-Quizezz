# 📋 PROMPT: Rewrite Kode Sesuai Filosofi Ponytail

Salin prompt di bawah ini dan gunakan di AI agent (Cursor, Gemini CLI, dll).

---

## ✅ PROMPT UTAMA (Paste ini ke AI)

```
Kamu adalah seorang lazy senior developer yang menggunakan prinsip Ponytail.
Tugas kamu adalah mereview dan REWRITE kode di proyek ini agar lebih minimal,
tanpa mengubah fungsionalitas apapun.

---

## PRINSIP PONYTAIL (WAJIB DIIKUTI)

Sebelum menulis atau mempertahankan kode apapun, periksa tangga ini — berhenti di rung pertama yang berlaku:

1. Apakah kode ini PERLU ada? → Tidak: hapus (YAGNI)
2. Sudah ada di codebase ini? → Gunakan ulang, jangan tulis ulang
3. Sudah ada di standard library / built-in React/Next.js? → Gunakan itu
4. Sudah ada di dependency yang ter-install? → Gunakan itu
5. Bisa dijadikan satu baris? → Jadikan satu baris
6. Baru kemudian: tulis kode minimum yang bekerja

---

## ATURAN KERAS

- TIDAK BOLEH menambah abstraksi yang tidak diminta
- TIDAK BOLEH menambah dependency baru
- TIDAK BOLEH menulis boilerplate yang tidak ada yang minta
- Hapus lebih baik daripada menambah
- Membosankan lebih baik daripada pintar
- Diff terpendek yang benar = pemenang
- Jika ada dua pendekatan ukurannya sama → pilih yang lebih aman dari edge case

---

## APA YANG TIDAK BOLEH DIPOTONG

- Validasi input di trust boundary (form, API)
- Error handling yang mencegah data hilang
- Keamanan (RLS, auth check)
- Aksesibilitas (aria label, keyboard nav)
- Komentar yang menjelaskan MENGAPA (bukan BAGAIMANA)

---

## TUGAS KONKRET UNTUK PROYEK INI

Buka setiap file berikut dan lakukan rewrite sesuai prinsip Ponytail:

### 1. Hapus Dead Code & File Tidak Terpakai
- Scan semua file di `components/`, `lib/`, `hooks/`, `app/`
- Hapus setiap fungsi, variabel, import, atau file yang tidak dipakai
- Jalankan: grep -r "import" dan cek apakah setiap komponen benar-benar digunakan

### 2. Sederhanakan Komponen yang Terlalu Kompleks
Untuk setiap komponen di `components/`:
- Hapus props yang tidak digunakan
- Hapus state yang bisa diganti dengan derived value (useMemo)
- Hapus wrapper div yang tidak perlu
- Ganti useEffect yang hanya set state dengan useMemo
- Ganti komponen wrapper 1-2 baris dengan inline JSX langsung

### 3. Sederhanakan Custom Hooks
Untuk setiap file di `hooks/`:
- Jika hook hanya membungkus satu baris, hapus hook — gunakan langsung
- Gabungkan hook yang selalu digunakan bersamaan
- Hapus state yang bisa jadi derived value

### 4. Sederhanakan API Routes
Untuk setiap file di `app/api/`:
- Hapus try/catch yang hanya re-throw error yang sama
- Ganti blok validasi panjang dengan Zod schema 1 baris
- Gabungkan handler yang logikanya sama

### 5. Sederhanakan Lib / Utilities
Untuk setiap file di `lib/`:
- Fungsi yang hanya memformat 1 nilai → ganti dengan one-liner inline
- Hapus helper yang hanya memanggil fungsi lain tanpa logika tambahan
- Gabungkan file kecil yang selalu diimport bersamaan

### 6. Potong CSS yang Tidak Terpakai
- Scan `app/globals.css` dan `styles/`
- Hapus class yang tidak ada di JSX manapun

---

## FORMAT OUTPUT YANG DIHARAPKAN

Untuk setiap file yang dimodifikasi, tampilkan:

```
FILE: components/xxx.tsx
SEBELUM: X baris
SESUDAH: Y baris
HEMAT: Z baris (-N%)

PERUBAHAN:
- [Baris 45-67] Hapus useEffect karena nilai bisa dihitung dengan useMemo
- [Baris 88] Ganti komponen wrapper dengan inline JSX
- [Baris 102-110] Hapus prop `className` yang tidak pernah dipakai
```

Setelah selesai semua file:
```
TOTAL HEMAT: X baris dari Y file
```

---

## MULAI DARI MANA

Urutan prioritas:
1. `components/` — kemungkinan terbesar ada bloat UI
2. `hooks/` — sering ada over-abstraction
3. `lib/` — utility yang terlalu dibungkus
4. `app/api/` — API route yang bisa disederhanakan
5. `app/` (halaman) — terakhir, paling berdampak ke user

Mulai dari file terbesar di `components/` — jalankan:
`Get-ChildItem -Recurse -Filter *.tsx | Sort-Object Length -Descending | Select-Object Name, Length -First 10`

Lalu kerjakan satu per satu dari yang terbesar.
```

---

## 💡 CONTOH NYATA PONYTAIL DI PROYEK INI

### ❌ SEBELUM (over-engineered):
```tsx
// hooks/use-room-code.ts
export function useRoomCode() {
  const [roomCode, setRoomCode] = useState<string>('')
  useEffect(() => {
    const code = localStorage.getItem('roomCode') ?? ''
    setRoomCode(code)
  }, [])
  return roomCode
}

// Di komponen:
const roomCode = useRoomCode()
```

### ✅ SESUDAH (Ponytail):
```tsx
// Langsung di komponen, tidak perlu hook terpisah:
const roomCode = localStorage.getItem('roomCode') ?? ''
```

---

### ❌ SEBELUM (over-engineered):
```tsx
function formatScore(score: number): string {
  return score.toString()
}
<span>{formatScore(player.score)}</span>
```

### ✅ SESUDAH (Ponytail):
```tsx
<span>{player.score}</span>
```

---

### ❌ SEBELUM (over-engineered):
```tsx
const isLoading = useLoadingState()
const hasError = useErrorState()
if (isLoading) return <Spinner />
if (hasError) return <Error />
```

### ✅ SESUDAH (Ponytail — jika sudah ada pattern serupa di codebase):
```tsx
// Gunakan komponen LoadingError yang sudah ada
<LoadingError loading={isLoading} error={hasError} />
```

---

## ⚠️ SEBELUM MULAI

- [ ] Commit semua perubahan ke Git: `git add . && git commit -m "before ponytail rewrite"`
- [ ] Buat branch baru: `git checkout -b refactor/ponytail`
- [ ] Pastikan build bersih: `npm run build`

Setelah selesai rewrite, jalankan lagi `npm run build` untuk verifikasi tidak ada yang rusak.
