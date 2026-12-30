# Laporan Audit & Bukti Pengujian Keamanan — Modul 11 (OWASP Top 10:2025)

Proyek: **CyberShield (`silpi-produk`)** — Varian Arsitektur Multi-Role Access Control (`ADMIN` & `PENGGUNA`)  
Stack: **Next.js `16.3.8`**, **Better Auth `1.7.30`**, **Prisma `7.10.1`**, **Vitest `3.2.7`**, **Node.js `v24.21.0`**  
Lingkungan Pengujian: Lokal (`http://localhost:3000`) menggunakan data sintetis (`@contoh.test`).

---

## 1. Tahap Persiapan: Lingkungan & Akun Uji Sintetis

- Direktori bukti audit `docs/bukti/` dan direktori cookie sesi sementara `.lab/` telah dibuat.
- `.lab/` telah dicatat di `.gitignore` agar cookie sesi tidak pernah masuk ke repositori.
- Tiga akun sintetis didaftarkan melalui `POST /api/auth/sign-up/email`:
  - **Ani** (`ani@contoh.test`) — peran `PENGGUNA`
  - **Budi** (`budi@contoh.test`) — peran `PENGGUNA`
  - **Admin** (`admin@contoh.test`) — peran `ADMIN` (dipromosikan via `prisma/jadikan-admin.ts`)
- Akun **Ani** memiliki dua record `Analysis` uji di database:
  - `bbbf362c-4911-4d34-a675-026cb5675795` (`isSafe: true` — ekuivalen `tersedia: true`)
  - `50cab519-5313-4b66-821c-5eb1ab0294bc` (`isSafe: false` — ekuivalen `tersedia: false`)

---

## 2. Bagian 1 — A01: Broken Access Control (IDOR + Cakupan Admin)

### 2.1 Bukti Sebelum Mitigasi (Reproduksi Celah IDOR)

Pada versi rentan sementara di `app/api/v1/analyses/[id]/route.ts` (`PATCH`), handler hanya memeriksa sesi login (`ambilSesi()`) tanpa memfilter `pemilikId`. Akun **Budi** (`PENGGUNA`) berhasil mengubah `recommendation` pada item milik **Ani** dengan respons `HTTP/1.1 200 OK`.

- Berkas bukti: [`a01-sebelum.txt`](./a01-sebelum.txt)

### 2.2 Mitigasi & Uji Regresi Otomatis (Vitest)

Perbaikan yang diterapkan:
1. Validasi parameter `id` (UUID) dan body request menggunakan `z.strictObject` (`lib/validation.ts`), mengembalikan `422` jika tidak valid atau terdapat field tak dikenal.
2. Otorisasi berbasis peran & kepemilikan pada `app/api/v1/analyses/[id]/route.ts`:
   ```ts
   const cakupan = pengguna.peran === "ADMIN" ? {} : { pemilikId: pengguna.id };
   const { count } = await prisma.analysis.updateMany({
     where: { id: idResult.id, ...cakupan },
     data: updateData,
   });
   ```
3. Jika `count === 0`, mencatat audit event melalui `catatKejadian("akses_ditolak", ...)` (`lib/logging/security-logger.ts`) dan mengembalikan status `404 Not Found` agar eksistensi item milik pengguna lain tidak bocor.
4. Uji regresi unit di `tests/api/item-idor.test.ts` (**4/4 lulus** via `npx vitest run tests/api/item-idor.test.ts`):
   - Tanpa sesi → `401`
   - `PENGGUNA` Budi mengubah item Ani → `404` dan `updateMany` dipanggil dengan filter `pemilikId: "u-budi"`
   - `ADMIN` mengubah item Ani → `200` dan `updateMany` dipanggil tanpa pembatasan `pemilikId`
   - Body dengan field tak dikenal (`pemilikId`) → `422`

### 2.3 Bukti Sesudah Mitigasi

- **Budi (`PENGGUNA`, bukan pemilik)** → `HTTP/1.1 404 Not Found` — berkas bukti: [`a01-sesudah.txt`](./a01-sesudah.txt)
- **Ani (`PENGGUNA`, pemilik sah)** → `HTTP/1.1 200 OK`
- **Admin (`ADMIN`)** → `HTTP/1.1 200 OK`

---

## 3. Bagian 2 — A05: SQL Injection

### 3.1 Bukti Sebelum Mitigasi

Pada versi rentan sementara di `lib/layanan/analyses.ts` (`cariAnalysesAman`), parameter `q` disisipkan langsung ke `prisma.$queryRawUnsafe` dengan interpolasi `'%${q}%'`. Pengujian dengan:

```bash
curl -s -G --data-urlencode "q=%' OR 1=1-- " http://localhost:3000/api/v1/analyses
```

membocorkan seluruh 9 baris termasuk record dengan `isSafe: false` (seperti item `50cab519-5313-4b66-821c-5eb1ab0294bc` milik Ani).

- Berkas bukti: [`a05-sql-sebelum.txt`](./a05-sql-sebelum.txt)

### 3.2 Mitigasi & Bukti Sesudah

Fungsi `cariAnalysesAman` diganti menggunakan query builder aman `prisma.analysis.findMany` (`isSafe: true`, `contains: q, mode: "insensitive"`, `take: 50`) dengan validasi panjang `q` melalui Zod `z.string().trim().max(50)` (`lib/layanan/analyses.ts` dan `lib/api/analyses-schema.ts`).

Pengulangan payload yang sama menghasilkan array kosong `"data":[]` (`total: 0`).

- Berkas bukti: [`a05-sql-sesudah.txt`](./a05-sql-sesudah.txt)

---

## 4. Bagian 2 — A05: Stored XSS

### 4.1 Bukti Sebelum Mitigasi (`a05-xss-sebelum.png`)

![Bukti Sebelum Mitigasi Stored XSS](./a05-xss-sebelum.png)

**Penjelasan Tangkapan Layar (`a05-xss-sebelum.png`):**

1. **Kondisi yang Terlihat:**
   - Pengujian dibuka pada halaman detail analisis milik akun **Ani** di `http://localhost:3000/history/bbbf362c-4911-4d34-a675-026cb5675795` (`https://portal-kampus.contoh.test/panduan-keamanan`).
   - Browser memunculkan dialog JavaScript native bertuliskan **`localhost:3000 menyatakan: 1`** (dengan tombol **`Oke`**).
   - Bagian **Rekomendasi Tindakan** tidak menampilkan teks payload secara literal karena browser telah mem-parsing payload sebagai elemen HTML.
2. **Akar Masalah (*Root Cause* — OWASP A05:2025 Stored XSS):**
   - Payload `<img src=x onerror=alert(1)>` disimpan ke kolom `recommendation` pada tabel `Analysis` di PostgreSQL.
   - Pada versi rentan sementara di `app/history/[id]/page.tsx`, field `analysis.recommendation` dirender memakai `dangerouslySetInnerHTML={{ __html: analysis.recommendation }}`.
   - Penggunaan `dangerouslySetInnerHTML` melewati mekanisme *auto-escaping* bawaan React, sehingga browser merender tag `<img>` mentah; saat `src="x"` gagal dimuat, atribut `onerror` mengeksekusi `alert(1)` pada origin aplikasi (`http://localhost:3000`).
3. **Dampak Keamanan:**
   - Karena payload tersimpan permanen di basis data (*Stored XSS*), skrip akan otomatis berjalan di browser setiap pengguna maupun `ADMIN` yang membuka halaman detail tersebut, berisiko mengakibatkan manipulasi DOM, phishing internal, atau tindakan tidak sah atas nama sesi korban.

### 4.2 Mitigasi & Bukti Sesudah

`dangerouslySetInnerHTML` telah dihapus dari `app/history/[id]/page.tsx` dan diganti kembali dengan rendering teks standar React (`{analysis.recommendation}`), sehingga payload HTML/JavaScript otomatis di-escape dan ditampilkan sebagai teks biasa tanpa mengeksekusi skrip.

> **Tangkapan layar sesudah mitigasi:** Simpan tangkapan layar setelah memuat ulang `http://localhost:3000/history/bbbf362c-4911-4d34-a675-026cb5675795` sebagai [`a05-xss-sesudah.png`](./a05-xss-sesudah.png).

---

## 5. Verifikasi Akhir

- **Pemindaian kode rentan (`dangerouslySetInnerHTML` & `queryRawUnsafe`)** pada `app/`, `lib/`, dan `components/`: **0 temuan**.
- **Pengujian otomatis Vitest** (`tests/api/item-idor.test.ts`, `tests/api/analyses.test.ts`, `tests/api/analyses-id.test.ts`, `tests/api/akses-analysis.test.ts`): **4/4 suite lulus (29/29 test passed)**.
