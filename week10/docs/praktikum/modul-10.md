# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

- **Nama / NIM**: silviana ginting / 105224001
- **Repositori**: https://github.com/silvi1206/105224001-CyberShield
- **Produk / Entitas Utama**: CyberShield (URL Security Analyzer) — Entitas `Analysis`
- **Versi `better-auth` Terpasang**: `better-auth@1.7.30` (diverifikasi melalui `npm ls better-auth`)

---

## 1. Rancangan Autentikasi

Autentikasi Modul 10 pada CyberShield dibangun menggunakan **Better Auth 1.7.30** yang dikonfigurasi pada [`lib/auth.ts`](../../lib/auth.ts) dan diekspos melalui Route Handler [`app/api/auth/[...all]/route.ts`](../../app/api/auth/%5B...all%5D/route.ts):

1. **Metode Masuk Email & Kata Sandi**:
   - Diaktifkan melalui `emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 }`.
   - Kata sandi di-hash menggunakan **Scrypt** bawaan Better Auth dan disimpan pada tabel `account` (kolom `password`), tidak pernah disimpan sebagai teks polos.
   - Server Action `masuk` pada [`app/(auth)/actions.ts`](../../app/(auth)/actions.ts) selalu mengembalikan pesan galat netral `"Email atau kata sandi salah."` baik saat validasi Zod gagal maupun saat `isAPIError` terjadi (mencegah enumerasi akun).
2. **Sesi Berbasis Database PostgreSQL (7 Hari) & Cookie `HttpOnly`**:
   - Disimpan pada tabel `Session` melalui `prismaAdapter(prisma, { provider: "postgresql" })` dengan masa berlaku `expiresIn: 604800` detik (7 hari) dan `updateAge: 86400` detik (1 hari).
   - Cookie sesi `better-auth.session_token` dikelola otomatis oleh plugin `nextCookies()` (ditempatkan sebagai elemen terakhir array `plugins`) dengan atribut `HttpOnly` agar tidak dapat dibaca JavaScript klien.
   - Menggunakan `advanced.database.generateId: "uuid"` agar seluruh primary key (`User`, `Session`, `Account`, `Verification`) selaras dengan kolom `@db.Uuid` PostgreSQL CyberShield.
3. **Proteksi Injeksi Peran (`input: false`)**:
   - Field tambahan `user.additionalFields.role` bertipe `["PENGGUNA", "ADMIN"]` dikonfigurasi dengan `defaultValue: "PENGGUNA"`, `required: false`, dan **`input: false`**.
   - Pada Server Action `daftar`, skema Zod (`SkemaDaftar`) hanya mengambil `name`, `email`, dan `password`, sehingga field ekstra seperti `role: "ADMIN"` otomatis dibuang di dua lapis sekaligus (Zod + Better Auth).
4. **Pembuatan Akun `ADMIN` via Skrip Server-Side**:
   - Promosi peran menjadi `ADMIN` tidak tersedia melalui API publik maupun formulir pendaftaran, melainkan hanya melalui skrip CLI server [`prisma/jadikan-admin.ts`](../../prisma/jadikan-admin.ts):
     ```bash
     node --experimental-strip-types prisma/jadikan-admin.ts admin@contoh.test
     ```

---

## 2. Matriks Akses (RBAC & Kepemilikan `pemilikId`)

Matriks izin *deny-by-default* didefinisikan pada [`lib/otorisasi.ts`](../../lib/otorisasi.ts) tanpa dependensi server (`Peran = "PENGGUNA" | "ADMIN"`). Tabel ini juga disinkronkan ke [`docs/keamanan.md`](../keamanan.md).

| Izin / Aksi (`resource:aksi`) | Rute / Server Action | Tamu | `PENGGUNA` | `ADMIN` | Aturan Kepemilikan (`pemilikId`) |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `analysis:baca-publik` | `GET /history`, `GET /api/v1/analyses` | Ya | Ya | Ya | Katalog publik tanpa catatan privat. |
| `analysis:buat` | `buatAnalysis` (`app/dasbor/actions.ts`) | `401` (ditolak) | Ya | Ya | Server selalu mengisi `pemilikId = p.id` dari sesi (tidak menerima dari form). |
| `analysis:baca-detail` | `GET /api/v1/analyses/[id]` | `401` | Ya (milik sendiri) / `404` (milik lain) | Ya | Filter `cakupanAnalysis(p)` -> `{ pemilikId: p.id }` untuk `PENGGUNA`, `{}` untuk `ADMIN`. |
| `analysis:ubah` | `PATCH /api/v1/analyses/[id]` | `401` | Ya (milik sendiri) / `404` (milik lain) | Ya | Filter `cakupanAnalysis(p)`. |
| `analysis:hapus` | `DELETE /api/v1/analyses/[id]`, `hapusAnalysis` | `401` | Ya (milik sendiri) / `404` (milik lain) | Ya | `deleteMany({ where: { id, ...cakupanAnalysis(p) } })`; API mengembalikan `204` atau `404`. |
| `analysis:kelola-semua` | `GET /dasbor`, `daftarAnalysisMilik`, `hapusAnalysisMilik` | `307` → `/masuk` | Tidak (`404` pada objek orang lain) | Ya | Hanya `ADMIN` yang mendapat filter `{}` (melewati batasan `pemilikId`). |
| `pengguna:lihat` | `GET /api/v1/pengguna` | `401` | `403` | Ya (`200`) | Mengembalikan DTO minimal `{ id, name, email, role }` tanpa `passwordHash`. |
| `pengguna:ubah-peran` | `prisma/jadikan-admin.ts` (khusus CLI/Admin) | `401` | `403` | Ya | Tidak diekspos melalui formulir pendaftaran publik. |

**Makna Kode Status Penolakan**:
- **`401 Unauthorized`**: Permintaan tidak menyertakan sesi valid (tamu / cookie kedaluwarsa / cookie palsu).
- **`403 Forbidden`**: Pengguna sudah terautentikasi, namun perannya tidak memiliki izin pada sumber daya tingkat peran (contoh: `PENGGUNA` mengakses `GET /api/v1/pengguna`).
- **`404 Not Found`**: Objek tidak ditemukan **atau** berada di luar cakupan kepemilikan `pemilikId` pengguna (mencegah enumerasi eksistensi UUID milik pengguna lain).

---

## 3. Penegakan Otorisasi di Server & Peran `proxy.ts`

### A. Lapisan Pemeriksaan per Pintu Masuk

| Pintu Masuk | Berkas | Lapisan Sesi | Lapisan Izin & Kepemilikan |
| :--- | :--- | :--- | :--- |
| Halaman `/dasbor` | [`app/dasbor/page.tsx`](../../app/dasbor/page.tsx) | `proxy.ts` (optimistik) + `sesiWajib()` di `lib/dal.ts` | `daftarAnalysisMilik(pengguna)` menerapkan `cakupanAnalysis(pengguna)`. |
| Server Action `buatAnalysis` | [`app/dasbor/actions.ts`](../../app/dasbor/actions.ts) | `ambilSesi()` | `boleh(p, "analysis:buat")` + validasi Zod (tanpa `pemilikId`) + `buatAnalysisMilik(p, data)`. |
| Server Action `hapusAnalysis` | [`app/dasbor/actions.ts`](../../app/dasbor/actions.ts) | `ambilSesi()` | Validasi UUID Zod + `hapusAnalysisMilik(p, id)` (`deleteMany` + `cakupanAnalysis(p)`). |
| `GET / PATCH / DELETE /api/v1/analyses/[id]` | [`app/api/v1/analyses/[id]/route.ts`](../../app/api/v1/analyses/%5Bid%5D/route.ts) | `ambilSesi()` → `401` bila kosong | `parseAnalysisId` (`400`) + `cakupanAnalysis(p)` / `hapusAnalysisMilik(p, id)` → `404` bila milik orang lain. |
| `GET /api/v1/pengguna` | [`app/api/v1/pengguna/route.ts`](../../app/api/v1/pengguna/route.ts) | `ambilSesi()` → `401` bila kosong | `boleh(p, "pengguna:lihat")` → `403` bila bukan `ADMIN`; DTO minimal `{ id, name, email, role }`. |
| Auth Actions (`daftar`, `masuk`, `keluar`) | [`app/(auth)/actions.ts`](../../app/(auth)/actions.ts) | `auth.api.*` + `headers()` | Zod membuang field ekstra (`role`), `redirect` diletakkan di luar `try...catch`. |

### B. Peran Optimistik `proxy.ts` & Uji Cookie Palsu
Berkas [`proxy.ts`](../../proxy.ts) menggunakan `getSessionCookie(request)` dari `better-auth/cookies` dengan `matcher: ["/dasbor/:path*", "/admin/:path*"]` (tidak mencakup `/masuk`, `/daftar`, maupun `/api/auth`). `proxy.ts` hanya melakukan pengalihan optimistik untuk UX agar tamu tanpa cookie segera diarahkan ke `/masuk`, **bukan** sebagai batas keamanan tunggal (sebagai mitigasi kelas kerentanan bypass middleware seperti CVE-2025-29927). Apabila penyerang menyisipkan cookie palsu `better-auth.session_token=palsu`, `proxy.ts` memang meloloskannya ke halaman `/dasbor`, namun `sesiWajib()` di [`lib/dal.ts`](../../lib/dal.ts) memverifikasi token tersebut ke PostgreSQL, mendapat hasil `null`, dan langsung mengalihkan kembali ke `/masuk`.

- **Hasil Pengujian Manual Cookie Palsu & DevTools**:
  [ISI: Tempel hasil pengamatan manual di browser/curl saat mengakses `/dasbor` tanpa cookie, dengan cookie palsu `better-auth.session_token=palsu`, serta tangkapan layar atribut `HttpOnly` pada DevTools — jangan sertakan nilai cookie asli]

---

## 4. Bukti Uji Akses Tidak Sah & Uji Regresi IDOR

### A. Tabel 10 Skenario Uji Modul 10 (`produk_test`)

| No | Berkas Uji | Skenario | Harapan | Hasil |
| :-: | :--- | :--- | :--- | :---: |
| 1 | `tests/api/akses-analysis.test.ts` | `DELETE /api/v1/analyses/[id]` tanpa sesi (tamu) | `401` (`application/problem+json`) | **LULUS** |
| 2 | `tests/api/akses-analysis.test.ts` | `DELETE /api/v1/analyses/[id]` oleh pengguna lain `B` (IDOR) | `404` (`application/problem+json`) | **LULUS** |
| 3 | `tests/api/akses-analysis.test.ts` | `DELETE /api/v1/analyses/[id]` oleh pemilik `A` | `204 No Content` | **LULUS** |
| 4 | `tests/api/akses-analysis.test.ts` | `DELETE /api/v1/analyses/[id]` oleh `ADMIN` | `204 No Content` | **LULUS** |
| 5 | `tests/api/akses-analysis.test.ts` | `GET /api/v1/pengguna` tanpa sesi (tamu) | `401` (`application/problem+json`) | **LULUS** |
| 6 | `tests/api/akses-analysis.test.ts` | `GET /api/v1/pengguna` oleh `PENGGUNA A` | `403` (`application/problem+json`) | **LULUS** |
| 7 | `tests/api/akses-analysis.test.ts` | `GET /api/v1/pengguna` oleh `ADMIN` | `200 OK` (DTO tanpa `passwordHash`) | **LULUS** |
| 8 | `tests/aksi/hapus-analysis.test.ts` | `hapusAnalysis` langsung tanpa sesi (tamu) | `sukses: false`, sisa baris DB = `1` | **LULUS** |
| 9 | `tests/aksi/hapus-analysis.test.ts` | `hapusAnalysis` langsung oleh pengguna lain `B` (IDOR) | `sukses: false`, pesan `"Analisis tidak ditemukan."`, sisa baris = `1` | **LULUS** |
| 10 | `tests/aksi/hapus-analysis.test.ts` | `hapusAnalysis` langsung oleh pemilik `A` | `sukses: true`, sisa baris DB = `0` | **LULUS** |

### B. Salinan Keluaran `npx vitest run` (Lulus 100%)

```text
 RUN  v3.2.7 D:/Project CyberShield/cybershield

 ✓ tests/aksi/hapus-analysis.test.ts (3 tests) 344ms
 ✓ tests/api/akses-analysis.test.ts (7 tests) 404ms
 ✓ tests/api/analyses-id.test.ts (9 tests) 466ms
 ✓ tests/security/authz-security.test.ts (9 tests) 1268ms
 ✓ tests/api/analyses.test.ts (9 tests) 346ms
 ✓ tests/crypto/signature.test.ts (10 tests) 45ms
 ✓ tests/api/cuaca.test.ts (2 tests) 10ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 15ms

 Test Files  8 passed (8)
      Tests  53 passed (53)
```

### C. Salinan Keluaran Uji Regresi IDOR (Filter `cakupanAnalysis` Dilepas Sementara)

Ketika `cakupanAnalysis` pada [`lib/otorisasi.ts`](../../lib/otorisasi.ts) diubah sementara agar mengembalikan `{}`, pengujian otomatis langsung menangkap celah IDOR pada Route Handler maupun Server Action:

```text
 RUN  v3.2.7 D:/Project CyberShield/cybershield

 ❯ tests/api/akses-analysis.test.ts (7 tests | 1 failed) 568ms
   × DELETE /api/v1/analyses/[id] — 'pengguna lain B (IDOR)' -> 404
     → AssertionError: expected 204 to be 404 // Object.is equality
 ❯ tests/aksi/hapus-analysis.test.ts (3 tests | 1 failed) 358ms
   × hapusAnalysis langsung — 'pengguna lain B (IDOR)' (sisa baris di DB: 1)
     → AssertionError: expected true to be false // Object.is equality

 Test Files  2 failed (2)
      Tests  2 failed | 8 passed (10)
```

Setelah `cakupanAnalysis` dikembalikan seperti semula, seluruh `53/53` uji Vitest, `npx tsc --noEmit`, dan `npm run lint` kembali lulus tanpa galat.

### D. Bukti Uji `curl` (`401`, `403`, `200`) & Uji Injeksi `role=ADMIN`

[ISI: Jalankan server lokal (`npm run dev`), daftarkan `a@contoh.test`, `b@contoh.test`, `admin@contoh.test`, jalankan `node --experimental-strip-types prisma/jadikan-admin.ts admin@contoh.test`, lalu tempel keluaran `curl -i` di sini dengan nilai cookie asli diredaksi menjadi `<REDACTED>`]

---

## 5. Keputusan Teknis

1. **Alasan Pemilihan Better Auth 1.x dibanding Auth.js v5**:
   - **Dukungan Penuh Email + Kata Sandi & Sesi Database**: Better Auth 1.x menyediakan alur `emailAndPassword` (hash Scrypt), tabel `Session` di PostgreSQL melalui `prismaAdapter`, dan pencabutan sesi server-side secara bawaan tanpa perlu menulis logika `Credentials` provider manual yang rawan salah konfigurasi seperti di Auth.js v5.
   - **Keamanan & Ergonomi Next.js 16 + TypeScript**: Mendukung atribut `input: false` untuk mencegah injeksi peran (`role`), plugin `nextCookies()` untuk Server Actions, serta `getSessionCookie()` untuk `proxy.ts` Next.js 16 dengan tipe TypeScript yang ketat.
2. **Alasan Pemilihan Status `404 Not Found` dibanding `403 Forbidden` untuk Akses Objek Milik Pengguna Lain**:
   - Mengembalikan `403 Forbidden` pada `GET/PATCH/DELETE /api/v1/analyses/[id]` akan memberi tahu penyerang bahwa UUID tersebut **benar-benar ada** di basis data (kebocoran informasi / *object existence oracle*).
   - Dengan menggabungkan filter kepemilikan `{ id, ...cakupanAnalysis(p) }` langsung pada kueri database dan mengembalikan **`404 Not Found`** (dan pesan `"Analisis tidak ditemukan."` di Server Action), penyerang tidak dapat membedakan antara ID yang tidak ada dan ID milik pengguna lain. Sebaliknya, `403 Forbidden` tetap digunakan pada endpoint tingkat peran seperti `GET /api/v1/pengguna` yang eksistensi endpoint-nya memang sudah diketahui.

---

## 6. Kendala dan Penyelesaian

1. **Ketidakcocokan Format ID Better Auth dengan Kolom `@db.Uuid` PostgreSQL**:
   - *Kendala*: Skema PostgreSQL CyberShield menggunakan `@db.Uuid` untuk primary key `User` dan `Session`, sedangkan generator ID bawaan Better Auth menghasilkan string acak non-UUID.
   - *Penyelesaian*: Menambahkan `advanced: { database: { generateId: "uuid" } }` pada [`lib/auth.ts`](../../lib/auth.ts) agar setiap ID yang dibangkitkan Better Auth berbentuk UUID v4 yang sah.
2. **Koeksistensi Tabel `Session` & `User` dengan Fitur Milestone 2–3**:
   - *Kendala*: CyberShield sudah memiliki implementasi sesi legacy (`tokenHash`) dan pengujian keamanan Milestone 2–3 (`tests/security/authz-security.test.ts` dan `test/rbac-auth.test.ts`).
   - *Penyelesaian*: Membuat kolom `User.passwordHash` dan `Session.tokenHash` bersifat opsional (nullable) pada migrasi `20261211084500_auth_dan_pemilik`, serta mengisi kolom `token` saat sesi legacy dibuat sehingga Better Auth 1.7.30 dan seluruh uji regresi Milestone 2–3 berjalan berdampingan tanpa konflik.
3. **Kendala Pribadi Selama Pengujian Manual**:
   - [ISI: Tambahkan kendala pribadi yang Anda temui saat mencoba browser/curl/PR jika ada]

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan**: Antigravity (AI Coding Assistant).
- **Bagian yang dibantu**: Audit status repositori & migrasi basis data, instalasi dan konfigurasi `better-auth@1.7.30` (`lib/auth.ts`, `app/api/auth/[...all]/route.ts`), pembuatan alur autentikasi (`app/(auth)/*`, `components/TombolKeluar.tsx`, `prisma/jadikan-admin.ts`), arsitektur RBAC + DAL + Proxy (`lib/otorisasi.ts`, `lib/dal.ts`, `proxy.ts`, `lib/layanan/analyses.ts`), halaman `/dasbor` & proteksi endpoint `/api/v1/analyses/[id]` serta `/api/v1/pengguna`, penyusunan 10 skenario uji Vitest + uji regresi IDOR, serta draf dokumentasi ini.
- **Cara Verifikasi**:
  1. Menjalankan `npm run db:test`, `npx prisma generate`, dan `npx prisma migrate status` (5 migrasi sinkron di `cybershield` & `produk_test`).
  2. Menjalankan `npx tsc --noEmit` (`0` galat) dan `npm run lint` (`0` galat, `0` peringatan).
  3. Menjalankan `npx vitest run` (`8/8` berkas uji, `53/53` skenario lulus pada basis data uji terisolasi `produk_test`).
  4. Menjalankan uji regresi IDOR dengan melepas sementara `cakupanAnalysis` (terbukti gagal `expected 204 to be 404` dan `expected true to be false`), lalu mengembalikan kode dan memverifikasi ulang seluruh uji lulus.
