# Dokumen Teknis Modul 12 — Pengujian Otomatis

**Nama/NIM**   : Silvi / 105224001  

---

## 1. Strategi Pengujian

### 1.1 Tabel Pemetaan Fitur Inti ke Lapisan Pengujian
Produk **CyberShield (`silpi-produk`)** memiliki entitas utama **`Analysis`** (`id` UUID, `url`, `riskScore`, `isSafe`, `recommendation`, `encryptedNotes`, `pemilikId`) dengan peran **`PENGGUNA`** dan **`ADMIN`**.

| Fitur Inti | Unit Test (Vitest + Mock) | Integration Test (Vitest + `produk_uji`) | End-to-End Test (Playwright) | Skenario Negatif |
| :--- | :--- | :--- | :--- | :--- |
| **1. Tambah Analisis URL** (`buatAnalysis` di `app/dasbor/actions.ts`, `POST /api/v1/analyses`) | `lib/validation.test.ts` (skema Zod `z.strictObject`), `lib/url-analyzer.test.ts`, dan `app/dasbor/actions.test.ts` (mock `ambilSesi`, `buatAnalysisMilik`, `revalidatePath`). | `tests/integrasi/dal-analysis.test.ts` menguji `buatAnalysisMilik` langsung ke `produk_uji` (verifikasi `pemilikId` dari sesi dan enkripsi AEAD `enc:v1:`). | `e2e/analysis.spec.ts`: login `pengguna1`, isi formulir `/dasbor`, simpan analisis baru, lalu verifikasi tampil di `/dasbor` dan `/history`. | Akses `/dasbor` tanpa login → dialihkan `/masuk`; `POST /api/v1/analyses` tanpa login → `401` & tidak ada baris baru; field asing `pemilikId` → ditolak Zod & diabaikan Server Action. |
| **2. Kelola & Hapus Analisis Berbasis Kepemilikan** (`GET`/`PATCH`/`DELETE /api/v1/analyses/[id]`, `hapusAnalysis`) | `lib/otorisasi.test.ts` (matriks `IZIN` & `cakupanAnalysis`), `app/dasbor/actions.test.ts` (`hapusAnalysis`), dan `tests/api/item-idor.test.ts` (mock `updateMany` + `pemilikId`). | `tests/integrasi/dal-analysis.test.ts`: `daftarAnalysisMilik`, `ambilAnalysisMilik`, dan `hapusAnalysisMilik` dengan akun sintetis `pemilik-a`, `pemilik-b`, dan `admin-uji`. | `e2e/akses.spec.ts`: `pengguna1` mengakses UUID analisis milik `pengguna2` (`22222222-2222-4222-8222-222222229002`) → `404` tanpa kebocoran data. | `ambilAnalysisMilik` lintas pemilik → `null`; `hapusAnalysisMilik` lintas pemilik → `false` & baris DB tetap `1`; `GET` lintas pemilik → `404` tanpa judul/URL korban. |
| **3. Pencarian Riwayat Analisis Aman** (`GET /api/v1/analyses?q=`, `cariAnalysesAman`) | `lib/validation.test.ts` (`listAnalysesQuerySchema`: `sortBy`, `isSafe`, `batas <= 50`) dan `lib/api/problem.test.ts` (RFC 9457). | `tests/integrasi/dal-analysis.test.ts`: menguji `cariAnalysesAman` terhadap query normal, panjang `> 50`, dan payload SQLi `%' OR 1=1-- `. | Terverifikasi bersama alur `/history` dan pemeriksaan hasil `GET /api/v1/analyses?q=` pasca-penolakan `POST` tanpa sesi di `e2e/akses.spec.ts`. | Payload SQL injection `%' OR 1=1-- ` → larik kosong `[]` (record `isSafe: false` tidak bocor); query invalid → `400 Problem Details`. |
| **4. Otorisasi Peran & Daftar Pengguna Admin** (`GET /api/v1/pengguna`, `lib/dal.ts`, `lib/otorisasi.ts`) | `lib/otorisasi.test.ts` (semua kombinasi `TAMU`/`PENGGUNA`/`ADMIN` × 4 izin) dan `lib/dal.test.ts` (`ambilSesi` fail-safe, `sesiWajib`). | Terverifikasi pada skenario peran `ADMIN` di `daftarAnalysisMilik` & `ambilAnalysisMilik` (`tests/integrasi/dal-analysis.test.ts`). | `e2e/akses.spec.ts`: `pengguna1` memanggil `GET /api/v1/pengguna` → `403`, sedangkan `admin` (kontrol positif) → `200`. | Tanpa sesi → `401`; peran `PENGGUNA` → `403` dan respons tidak mengandung `@uji.local`. |

### 1.2 Alasan Pemilihan Lapisan Pengujian
- **Lapisan Unit (bawah piramida — banyak & cepat, milidetik):** Dipilih untuk skema Zod, fungsi murni (`boleh`, `cakupanAnalysis`, `analyzeUrl`, kriptografi SHA-256/HMAC/AEAD/Ed25519, logger, problem details), dan isolasi Server Action (`vi.mock`) agar umpan balik cepat tanpa bergantung pada PostgreSQL atau server Next.js.
- **Lapisan Integrasi (tengah piramida — ratusan milidetik sampai detik):** Dipilih untuk fungsi Data Access Layer (`lib/layanan/analyses.ts`) karena filter Prisma (`where: { id, ...cakupanAnalysis(p) }`, `deleteMany`, `findMany`) dan enkripsi database harus dibuktikan langsung terhadap mesin PostgreSQL nyata pada basis data uji terpisah (`produk_uji`), mengingat Vitest tidak mendukung *async Server Component* secara langsung.
- **Lapisan End-to-End (atas piramida — sedikit & menyeluruh, puluhan detik):** Dipilih untuk membuktikan integrasi utuh *build* produksi Next.js (`next build && next start`), *routing*, `proxy.ts`, cookie sesi Better Auth (`storageState`), formulir UI, dan status HTTP aktual (`307`/`/masuk`, `401`, `403`, `404`, `200`) di peramban nyata.

---

## 2. Konfigurasi dan Data Uji

### 2.1 Konfigurasi Vitest Dua Project (`vitest.config.mts`)
- **Project `unit`**: Mencakup `{lib,app,components}/**/*.test.{ts,tsx}` beserta suite unit murni (`tests/crypto/**/*.test.ts`, `tests/eksternal/**/*.test.ts`, `tests/api/item-idor.test.ts`, `tests/api/cuaca.test.ts`) tanpa menyentuh PostgreSQL.
- **Project `integrasi`**: Mencakup `tests/integrasi/**/*.test.ts`, memuat variabel `.env.test` melalui `loadEnv(mode, process.cwd(), "")`, menjalankan `setupFiles: ["./tests/setup-integrasi.ts"]`, dan menetapkan **`fileParallelism: false`**.
- **Alasan `fileParallelism: false`**: Seluruh berkas uji integrasi berbagi satu basis data uji yang sama (`produk_uji`) dan memanggil `bersihkanDb()` pada `beforeEach`. Bila berkas berjalan paralel, dua berkas uji dapat saling menghapus data atau memicu tabrakan *unique constraint* (`email`) secara acak.
- **Coverage v8**: `include: ["lib/**/*.ts", "app/**/actions.ts"]`, `exclude: ["lib/prisma.ts", "lib/auth.ts", "**/*.test.ts"]`, reporter `["text", "html"]`, ambang **`lines: 70`** dan **`branches: 60`**.

### 2.2 Basis Data Terpisah, Penjaga, Fixture, dan Seed Sintetis
- **Basis data terpisah**: Pengujian integrasi dan E2E berjalan khusus pada database **`produk_uji`** yang dikonfigurasi melalui `.env.test` (diabaikan di `.gitignore`; templat aman disimpan di `.env.test.example`).
- **Penjaga berlapis (`_uji`)**:
  1. `scripts/cek-db-uji.ts` dijalankan di awal skrip `db:uji` — keluar kode `1` bila `.env.test` tidak ada atau nama DB pada `DATABASE_URL` tidak memuat `_uji` (tanpa pernah mencetak nilai URL).
  2. `tests/setup-integrasi.ts` mem-mock `server-only`, melempar galat bila `DATABASE_URL` tidak memuat `_uji`, dan menutup koneksi `prisma.$disconnect()` di `afterAll`.
  3. `tests/fixture.ts` memeriksa `pastikanDatabaseUji()` di dalam `bersihkanDb`, `buatAkunUji`, dan `buatAnalysisUji`.
- **Fixture & Seed Sintetis (`tests/fixture.ts`, `prisma/seed-uji.ts`)**: Menggunakan domain rekaan `@uji.local` dan sandi dari `process.env.SANDI_UJI`. Akun dibuat lewat `auth.api.signUpEmail` (Better Auth) lalu peran `ADMIN` disetel melalui `prisma.user.update`. Dua record `Analysis` diberi UUID deterministik (`11111111-1111-4111-8111-111111119001` milik `pengguna1` dan `22222222-2222-4222-8222-222222229002` milik `pengguna2`) sebagai padanan ID `9001`/`9002` untuk kolom `@db.Uuid`.

### 2.3 Konfigurasi Playwright (`playwright.config.ts`)
- Memuat `.env.test` dengan `dotenv` sebelum `webServer` berjalan sehingga `next build` dan `next start -p 3100` terhubung ke `produk_uji` (port `3100` terpisah dari `next dev` port `3000`).
- `workers: 1`, `fullyParallel: false` (satu DB uji bersama), `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 2 : 0`, `trace: "on-first-retry"`, reporter `[["list"], ["html", { open: "never" }]]`.
- **Setup project & `storageState`**: `e2e/auth.setup.ts` login sekali untuk `pengguna1`, `pengguna2`, dan `admin` lalu menyimpan cookie ke `playwright/.auth/<akun>.json` (dikecualikan di `.gitignore`). Project `chromium` bergantung pada `setup` (`dependencies: ["setup"]`), sedangkan skenario tanpa login memakai `storageState: { cookies: [], origins: [] }`.

---

## 3. Hasil Vitest

### 3.1 Keluaran Asli `npm run test:unit` & `npm run test:integrasi`

**Project `unit` (`npm run test:unit` — 16 berkas, 89 uji lulus):**
```text
 RUN  v5.1.2 D:/webprak/week11

 ✓  unit  lib/url-analyzer.test.ts (4 tests) 15ms
 ✓  unit  lib/logging/security-logger.test.ts (3 tests) 68ms
 ✓  unit  app/dasbor/actions.test.ts (7 tests) 90ms
 ✓  unit  tests/eksternal/cuaca.test.ts (4 tests) 135ms
 ✓  unit  lib/api/problem.test.ts (5 tests) 80ms
 ✓  unit  lib/auth/auth-helpers.test.ts (4 tests) 324ms
 ✓  unit  tests/crypto/signature.test.ts (10 tests) 135ms
 ✓  unit  lib/crypto/test/aead.test.ts (6 tests) 68ms
 ✓  unit  lib/dal.test.ts (3 tests) 63ms
 ✓  unit  lib/crypto/test/hmac.test.ts (4 tests) 47ms
 ✓  unit  lib/crypto/test/hash.test.ts (4 tests) 30ms
 ✓  unit  lib/otorisasi.test.ts (13 tests) 21ms
 ✓  unit  lib/validation.test.ts (13 tests) 39ms
 ✓  unit  tests/api/cuaca.test.ts (2 tests) 37ms
 ✓  unit  tests/api/item-idor.test.ts (4 tests) 45ms
 ✓  unit  app/(auth)/actions.test.ts (3 tests) 59ms
```

**Project `integrasi` (`npm run test:integrasi` — 1 berkas, 5 uji lulus pada `produk_uji`):**
```text
 ✓  integrasi  tests/integrasi/dal-analysis.test.ts (5 tests) 2104ms
   ✓ Integration test DAL Analysis pada basis data uji (produk_uji) (5)
     ✓ daftarAnalysisMilik hanya mengembalikan analisis milik pemanggil untuk PENGGUNA 765ms
     ✓ ambilAnalysisMilik mengembalikan null saat PENGGUNA meminta analisis milik orang lain (IDOR) 340ms
     ✓ hapusAnalysisMilik terhadap analisis milik pengguna lain mengembalikan false dan tidak menghapus baris 329ms
     ✓ cariAnalysesAman dengan payload SQL injection mengembalikan [] dan tidak membocorkan item isSafe=false 327ms
     ✓ buatAnalysisMilik menyimpan analisis dengan pemilikId dari sesi dan mengenkripsi catatan AEAD 337ms

 Test Files  17 passed (17)
      Tests  94 passed (94)
```

### 3.2 Bukti Uji Merah 1 (Unit Test Server Action `buatAnalysis`)
Saat `app/dasbor/actions.ts` diubah sementara menjadi mengambil `id` pemilik dari `String(formData.get("pemilikId") ?? pengguna.id)`:

```text
 FAIL   unit  app/dasbor/actions.test.ts > Server Action buatAnalysis (app/dasbor/actions.ts) > pemilik diambil dari sesi, bukan dari formulir (anti mass assignment pemilikId)
AssertionError: expected "vi.fn()" to be called with arguments: [ ObjectContaining{…}, …(1) ]

Received:
  1st vi.fn() call:
@@ -1,9 +1,9 @@
  [
    {
      "email": "pengguna1@uji.local",
-     "id": "u-1",
+     "id": "u-2",
      "name": "Pengguna 1",
      "peran": "PENGGUNA",
    },

 Test Files  1 failed | 5 passed (6)
      Tests  1 failed | 46 passed (47)
```
Setelah kode dikembalikan ke `buatAnalysisMilik(pengguna, parsed.data)`, seluruh uji unit kembali hijau (`0 failed`).

### 3.3 Bukti Uji Merah 2 (Integration Test DAL `ambilAnalysisMilik`)
Saat filter `...cakupanAnalysis(p)` pada `ambilAnalysisMilik` di `lib/layanan/analyses.ts` dihapus sementara:

```text
 FAIL   integrasi  tests/integrasi/dal-analysis.test.ts > Integration test DAL Analysis pada basis data uji (produk_uji) > ambilAnalysisMilik mengembalikan null saat PENGGUNA meminta analisis milik orang lain (IDOR)
AssertionError: expected { …(12) } to be null

- Expected:
null

+ Received:
{
  "id": "bea4844c-28da-4a67-b93d-8fdebcca75d9",
  "pemilikId": "10d95c5f-bd73-4efd-875e-ac761e5e4f7f",
  "recommendation": "Catatan privat milik pemilik-b",
  "url": "https://rahasia-b.uji.local/privat",
  ...
}

 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
```
Setelah filter `...cakupanAnalysis(p)` dikembalikan, seluruh uji integrasi kembali lulus 100%.

---

## 4. Hasil Playwright

### 4.1 Keluaran Asli `npx playwright test` (Build Produksi Port `3100`)
```text
Seed uji selesai: 3 akun dan 2 analysis sintetis.
◇ injected env (6) from .env.test

Running 9 tests using 1 worker

  ok 1 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai pengguna1 (3.4s)
  ok 2 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai pengguna2 (861ms)
  ok 3 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai admin (936ms)
  ok 4 [chromium] › e2e\akses.spec.ts:8:3 › tanpa login › halaman dasbor tambah analisis dialihkan ke /masuk (1.0s)
  ok 5 [chromium] › e2e\akses.spec.ts:15:3 › tanpa login › POST /api/v1/analyses ditolak 401 dan tidak menambah item baru di basis data (341ms)
  ok 6 [chromium] › e2e\akses.spec.ts:45:3 › sebagai pengguna1 › peran salah: GET /api/v1/pengguna ditolak 403 tanpa bocor email (211ms)
  ok 7 [chromium] › e2e\akses.spec.ts:53:3 › sebagai pengguna1 › objek milik pengguna2 menghasilkan 404 tanpa data (218ms)
  ok 8 [chromium] › e2e\akses.spec.ts:65:3 › sebagai admin (kontrol positif) › GET /api/v1/pengguna dapat dibaca dengan status 200 (201ms)
  ok 9 [chromium] › e2e\analysis.spec.ts:5:1 › pengguna menambah analisis URL lewat formulir dasbor dan melihatnya di riwayat publik (1.7s)

  9 passed (38.5s)
```

### 4.2 Tabel Skenario Akses Tidak Sah & Kontrol Positif

| Permintaan | Akun / `storageState` | Status Diharapkan | Status Aktual | Asersi Tambahan |
| :--- | :--- | :---: | :---: | :--- |
| `GET /dasbor` | Tanpa login (`cookies: []`) | Dialihkan ke `/masuk` | Dialihkan ke `/masuk` (**LULUS**) | `expect(page).toHaveURL(/\/masuk/)` |
| `POST /api/v1/analyses` | Tanpa login (`cookies: []`) | `401` | `401` (**LULUS**) | Query `GET /api/v1/analyses?q=tanpa-sesi-ilegal` mengembalikan `data: []` (tidak ada baris baru) |
| `GET /api/v1/pengguna` | `pengguna1@uji.local` (`PENGGUNA`) | `403` | `403` (**LULUS**) | Isi respons tidak memuat `"@uji.local"` |
| `GET /api/v1/analyses/22222222-2222-4222-8222-222222229002` | `pengguna1@uji.local` (`PENGGUNA`) | `404` | `404` (**LULUS**) | Isi respons tidak memuat `"Komposter kampus"` / `"komposter-kampus"` |
| `GET /api/v1/pengguna` (kontrol positif) | `admin@uji.local` (`ADMIN`) | `200` | `200` (**LULUS**) | `body.data.length >= 3` |

### 4.3 Tangkapan Layar Laporan HTML Playwright
Laporan HTML dihasilkan pada `playwright-report/` (9/9 uji lulus, `Failed: 0`, `Flaky: 0`, `Skipped: 0`, total waktu `27.5s`):

![Laporan HTML Playwright Modul 12 — 9 Passed](../bukti/playwright-report-modul-12.png)

---

## 5. Cakupan Kode dan Audit Dependensi

### 5.1 Ringkasan Laporan Cakupan (`npm run test:cakupan` — v8)

| Ringkasan | `% Stmts` | `% Branch` | `% Funcs` | `% Lines` | Ambang | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **All files** | **75,88%** | **68,21%** | **80,31%** | **76,42%** | Lines ≥ 70%, Branch ≥ 60% | **LULUS** |
| `app/dasbor/actions.ts` | 96,55% | 88,88% | 100% | 96,55% | — | Sangat baik |
| `lib/dal.ts` | 100% | 100% | 100% | 100% | — | Penuh |
| `lib/otorisasi.ts` | 100% | 100% | 100% | 100% | — | Penuh |
| `lib/url-analyzer.ts` | 100% | 100% | 100% | 100% | — | Penuh |
| `lib/validation.ts` | 91,66% | 100% | 66,66% | 91,66% | — | Sangat baik |
| `lib/layanan/analyses.ts` | 72,41% | 76,92% | 66,66% | 74,07% | — | Lulus |
| `lib/logging/security-logger.ts` | 95,23% | 87,50% | 100% | 100% | — | Sangat baik |
| `lib/api/problem.ts` | 100% | 95% | 100% | 100% | — | Penuh |
| `lib/eksternal/cuaca.ts` | 100% | 90% | 100% | 100% | — | Penuh |

![Laporan HTML Cakupan Kode Vitest v8 Modul 12](../bukti/coverage-report-modul-12.png)

**Analisis Baris yang Belum Tercakup:**
- `lib/layanan/analyses.ts` baris `51–82` (`daftarAnalysesPublik`): memakai direktif `"use cache"` / `cacheLife("hours")` yang memerlukan runtime cache Next.js, sehingga dibuktikan secara nyata pada lapisan E2E Playwright (`e2e/analysis.spec.ts` saat mengunjungi `/history`).
- `lib/auth/session.ts` (`34,28%` lines): merupakan modul sesi legacy Milestone 2 (bagian query `prisma.session` pada sesi legacy), sedangkan proyek Modul 10–12 menggunakan Better Auth (`lib/dal.ts`, cakupan `100%`).
- `app/(auth)/actions.ts` baris `59–67, 100`: cabang `isAPIError(err)` Better Auth saat pendaftaran duplikat / kredensial salah di Server Action.

### 5.2 Audit Dependensi (`docs/bukti/audit-modul-12.txt`)
Perintah `npm audit --omit=dev --audit-level=high` menghasilkan **kode keluar `1`** dengan **7 temuan (1 moderate, 4 high, 2 critical)** — turun dari sebelumnya 10 temuan (4 critical) setelah upgrade ke Vitest `5.1.2` yang menutup `tinypool` dan `@vitest/mocker`:
- `next@16.3.8` (`CRITICAL`): membutuhkan upgrade luar rentang ke `next@16.5.3` (`--force`); dijadwalkan upgrade terkendali dengan uji regresi penuh.
- `cross-spawn@7.0.0–7.1.0` (`CRITICAL`) & `semver` (`MODERATE`): dapat diperbaiki via `npm audit fix` non-breaking + `npm ci`; tidak dipanggil dengan input pengguna di runtime web.
- `effect` & `mysql2` via `prisma@7.10.1` (`HIGH`): `--force` menyarankan *downgrade* ke `prisma@6.19.3` yang merusak adapter Prisma 7; selain itu aplikasi memakai PostgreSQL (`pg`), bukan MySQL.

Penjelasan lengkap triase dan mitigasi telah dicatat pada **[`docs/keamanan.md`](../keamanan.md#6-pengujian-otomatis--audit-dependensi-modul-12)**.

### 5.3 Isi `.github/dependabot.yml`
```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
```

---

## 6. Kendala dan Penyelesaian

1. **Konflik peer dependency `@types/node@20` saat upgrade ke Vitest 5.1.2:**
   - *Penyebab:* Vitest 5 mensyaratkan `@types/node` `^22.0.0 || >=24.0.0`, sementara `package.json` lama masih mencantumkan `^20`.
   - *Penyelesaian:* Memperbarui `@types/node` ke `^24` (sesuai Node.js `v24.21.0`) sehingga instalasi Vitest `5.1.2` dan `@vitejs/plugin-react@^5` berhasil tanpa `--force`.
2. **Prisma Migrate menolak `prisma migrate reset --force` saat dijalankan oleh agen AI:**
   - *Penyebab:* Mekanisme pengaman bawaan Prisma 7 memblokir perintah destruktif `migrate reset` ketika mendeteksi lingkungan agen AI.
   - *Penyelesaian:* Mematuhi aturan berhenti tanpa mengakali pengaman; menerapkan migrasi non-destruktif `prisma migrate deploy` pada database kosong `produk_uji` untuk uji integrasi dan menyerahkan eksekusi `npm run db:uji` penuh kepada pengguna di terminal lokal.
3. **Timeout pengunduhan browser Playwright (`ETIMEDOUT` ke `cdn.playwright.dev`):**
   - *Penyebab:* Koneksi jaringan lokal mengalami *timeout* saat mengunduh arsip Chrome for Testing (`150.171.110.97:443`).
   - *Penyelesaian:* Mengonfigurasi `playwright.config.ts` agar memakai kanal resmi Playwright `channel: "chrome"` bila Google Chrome tersedia di Windows lokal (`!process.env.GITHUB_ACTIONS`), sementara pada GitHub Actions tetap memakai Chromium bawaan Playwright.
4. **Kegagalan `next build` pada `next/font/google` (offline) dan prerender `/api/v1/public-key`:**
   - *Penyebab:* `next/font/google` gagal mengunduh font Geist saat koneksi ke Google Fonts terputus, dan `GET /api/v1/public-key` diprerender statis oleh `cacheComponents: true` sebelum runtime key tersedia.
   - *Penyelesaian:* Mengganti deklarasi font ke *system font stack* pada `app/layout.tsx` & `app/globals.css`, serta menambahkan `await connection()` pada `app/api/v1/public-key/route.ts` agar selalu dirender dinamis di runtime.
5. **ESLint memindai berkas laporan `coverage/`:**
   - *Penyebab:* `eslint.config.mjs` belum mengecualikan direktori hasil pengujian (`coverage/**`, `playwright-report/**`, `test-results/**`).
   - *Penyelesaian:* Menambahkan direktori artefak uji ke `globalIgnores` pada `eslint.config.mjs` sehingga `npm run lint` lulus cepat dengan 0 galat dan 0 peringatan.

---

## 7. Catatan Pemanfaatan AI

| Aspek | Rincian |
| :--- | :--- |
| **Alat AI** | Antigravity (AI Coding Assistant) pada lingkungan editor lokal. |
| **Perintah Utama** | Meminta pengerjaan Praktikum PAW Modul 12 (Vitest & Playwright) secara berurutan dari Langkah 0 hingga Bagian 5 dan penyusunan Dokumen Teknis `docs/praktikum/modul-12.md` tanpa menjalankan perintah Git/branch. |
| **Bagian yang Dibuat / Dibantu AI** | - Penyiapan konfigurasi `vitest.config.mts`, `playwright.config.ts`, `scripts/cek-db-uji.ts`, `.env.test.example`, `.github/dependabot.yml`, dan penyesuaian `package.json` / `.gitignore` / `eslint.config.mjs`.<br>- Penulisan unit test (`lib/validation.test.ts`, `lib/otorisasi.test.ts`, `app/dasbor/actions.test.ts`, `lib/url-analyzer.test.ts`, `lib/dal.test.ts`, `lib/api/problem.test.ts`, `lib/logging/security-logger.test.ts`, `lib/auth/auth-helpers.test.ts`, `app/(auth)/actions.test.ts`), integration test (`tests/setup-integrasi.ts`, `tests/fixture.ts`, `tests/integrasi/dal-analysis.test.ts`), seed (`prisma/seed-uji.ts`), dan E2E Playwright (`e2e/auth.setup.ts`, `e2e/analysis.spec.ts`, `e2e/akses.spec.ts`).<br>- Penguatan autentikasi `POST /api/v1/analyses` (`ambilSesi()` → `401`) dan penambahan fungsi DAL `ambilAnalysisMilik`.<br>- Penyusunan draf dokumen `docs/praktikum/modul-12.md` dan pembaruan Bagian 6 di `docs/keamanan.md`. |
| **Cara Memverifikasi Hasil AI** | 1. **Uji merah sengaja (mutation check):** Merusak sementara sumber `pemilikId` di `app/dasbor/actions.ts` dan menghapus filter `cakupanAnalysis(p)` di `lib/layanan/analyses.ts`, membuktikan kedua uji berubah merah, lalu mengembalikan kode hingga hijau kembali.<br>2. **Eksekusi langsung seluruh runner:** Menjalankan `npm run lint`, `npx tsc --noEmit`, `npm run test:cakupan` (17/17 berkas, 94/94 tes, 76,42% lines / 68,21% branches), dan `npx playwright test` pada build produksi (9/9 lulus).<br>3. **Audit dependensi aktual:** Menjalankan `npm audit --omit=dev --audit-level=high > docs/bukti/audit-modul-12.txt` dan memverifikasi seluruh angka keluaran sesuai hasil terminal sebenarnya. |
