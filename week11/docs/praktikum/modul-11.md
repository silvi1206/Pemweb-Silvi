# Dokumen Teknis Modul 11 — Laboratorium Keamanan Aplikasi Web

**Nama/NIM**   : Silvi / 105224001  

---

## 1. Pernyataan Batas Etis dan Lingkungan Uji

### 1.1 Pernyataan Batas Etis Pengujian
Seluruh kegiatan reproduksi celah, pengambilan bukti sebelum/sesudah mitigasi, dan pengujian keamanan pada Modul 11 ini mematuhi batas etis laboratorium keamanan aplikasi web secara ketat:
1. **Target Pengujian**: Hanya ditujukan pada produk **CyberShield (`silpi-produk`)** milik sendiri yang berjalan pada lingkungan lokal **`http://localhost:3000`**.
2. **Data & Akun Pengujian**: Menggunakan akun dan data sintetis rekaan dengan domain cadangan **`@contoh.test`** (`ani@contoh.test`, `budi@contoh.test`, `admin@contoh.test`) serta URL rekaan (`*.contoh.test`), bukan akun atau data nyata milik pengguna lain.
3. **Larangan Target Eksternal**: Tidak ada payload pengujian yang dikirimkan ke produk teman, situs kampus, situs hasil deployment pihak lain, maupun layanan publik mana pun (selaras dengan batas etika akademik dan Pasal 30 UU ITE).
4. **Responsible Disclosure & Kebersihan Kode**: Apabila menemukan kerentanan pada repositori pihak lain saat membaca kode, tidak dilakukan eksploitasi melainkan pelaporan secara privat kepada pemilik repositori atau asisten praktikum. Seluruh kode rentan sementara bertanda `// LAB, RENTAN` telah dihapus kembali setelah pengambilan bukti sebelum mitigasi, dan folder cookie sesi `.lab/` tercatat pada `.gitignore`.

### 1.2 Lingkungan Uji & Versi Dependensi
Hasil verifikasi langsung di terminal lokal (`node -v` dan `npm ls next better-auth @prisma/client vitest zod --depth=0`):

```text
v24.21.0
silpi-produk@0.1.0 D:\webprak\week11
+-- @prisma/client@7.10.1
+-- better-auth@1.7.30
+-- next@16.3.8
+-- vitest@3.2.7
`-- zod@4.6.7
```

| Komponen | Versi Terpasang | Keterangan |
| :--- | :--- | :--- |
| **Target Lokal** | `http://localhost:3000` | Next.js 16 dev server + PostgreSQL lokal |
| **Node.js** | `v24.21.0` | Memenuhi acuan Node.js 24 LTS |
| **Next.js** | `16.3.8` | Memenuhi syarat minimal `16.3.8` |
| **Better Auth** | `1.7.30` | Autentikasi sesi database (`better-auth.session_token`) |
| **Prisma Client** | `7.10.1` | ORM PostgreSQL dengan adapter `@prisma/adapter-pg` |
| **Vitest & Zod** | `3.2.7` & `4.6.7` | Uji regresi otomatis dan validasi skema `z.strictObject` |

### 1.3 Akun Sintetis dan Data Uji (`@contoh.test`)

| Akun | Email | Peran DB | Fungsi Uji |
| :--- | :--- | :---: | :--- |
| **Ani** | `ani@contoh.test` | `PENGGUNA` | Pemilik sah 2 data `Analysis` uji (`isSafe: true` dan `isSafe: false`) |
| **Budi** | `budi@contoh.test` | `PENGGUNA` | Penguji akses lintas pemilik (skenario IDOR terhadap data milik Ani) |
| **Admin** | `admin@contoh.test` | `ADMIN` | Penguji otorisasi peran administrator (dipromosikan via `prisma/jadikan-admin.ts`) |

Data sintetis `Analysis` milik **Ani** (`pemilikId: d13db918-16e7-4234-a3a7-df0c2e379a3a`):
- **Item 1 (`isSafe: true`, ekuivalen `tersedia: true`)**: ID `bbbf362c-4911-4d34-a675-026cb5675795` — URL `https://portal-kampus.contoh.test/panduan-keamanan`.
- **Item 2 (`isSafe: false`, ekuivalen `tersedia: false`)**: ID `50cab519-5313-4b66-821c-5eb1ab0294bc` — URL `http://hadiah-rahasia-internal.contoh.test/klaim-privat`.

---

## 2. Matriks Akses dan Uji Akses Tidak Sah

### 2.1 Matriks Akses Multi-Peran (Diperbarui dari Modul 10)
Pemetaan hak akses pada entitas utama produk (**`Analysis`**) untuk peran **`Tamu`**, **`PENGGUNA`**, dan **`ADMIN`** (ditegakkan pada Data Access Layer `lib/dal.ts`, modul otorisasi `lib/otorisasi.ts`, Server Actions `app/dasbor/actions.ts`, dan Route Handlers `/api/v1/**` — tidak bergantung pada `proxy.ts` semata):

| Aksi / Izin | Rute / Server Action | Tamu (Tanpa Sesi) | `PENGGUNA` | `ADMIN` | Aturan Kepemilikan (`pemilikId`) & Status |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Daftar analisis publik aman | `GET /api/v1/analyses?q=` | `200` (hanya `isSafe: true`) | `200` (hanya `isSafe: true`) | `200` (hanya `isSafe: true`) | Pencarian publik dibatasi `isSafe: true` & `take: 50` via Prisma `findMany` |
| Baca detail analisis | `GET /api/v1/analyses/[id]` | `401` | `200` (milik sendiri) / `404` (milik lain) | `200` (semua data) | Filter `cakupanAnalysis(pengguna)` (`{ pemilikId: p.id }` / `{}`) |
| Ubah parsial analisis | `PATCH /api/v1/analyses/[id]` | `401` | `200` (milik sendiri) / `404` (milik lain) | `200` (semua data) | **Atomik `updateMany`** dengan `where: { id, ...cakupan }`; `422` jika body invalid; `count === 0` dicatat via `catatKejadian("akses_ditolak")` → `404` |
| Hapus analisis | `DELETE /api/v1/analyses/[id]`, `hapusAnalysis` | `401` | `204` (milik sendiri) / `404` (milik lain) | `204` (semua data) | `deleteMany({ where: { id, ...cakupanAnalysis(p) } })`; `409` jika masih punya indikator |
| Buat analisis di dasbor | `buatAnalysis` (`app/dasbor/actions.ts`) | Ditolak (`401`/pesan masuk) | Diizinkan | Diizinkan | Server mengisi `pemilikId = p.id` dari sesi, bukan input klien |
| Lihat daftar pengguna | `GET /api/v1/pengguna` | `401` | `403` | `200` | DTO minimal `{ id, name, email, role }` tanpa `passwordHash` |
| Promosi peran pengguna | `prisma/jadikan-admin.ts` | Tidak ada rute | Tidak ada rute | CLI server | `role` pada Better Auth diset `input: false` (anti mass-assignment) |

![Gambar 1. Alur Kontrol Akses PATCH /api/v1/analyses/[id] Sebelum vs Sesudah Mitigasi IDOR](./gambar/alur-mitigasi-idor-a01.svg)

### 2.2 Hasil Uji `PATCH` Budi terhadap Item Ani (Sebelum vs Sesudah)

#### Bukti Sebelum Mitigasi (`200 OK` — [`docs/bukti/a01-sebelum.txt`](../bukti/a01-sebelum.txt))
Pada versi rentan sementara (`app/api/v1/analyses/[id]/route.ts` hanya memanggil `ambilSesi()` dan `prisma.analysis.update({ where: { id } })` tanpa filter `pemilikId`), **Budi** (`budi@contoh.test`) berhasil mengubah `recommendation` pada item milik **Ani** (`bbbf362c-4911-4d34-a675-026cb5675795`):

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/json
Date: Tue, 15 Dec 2026 08:55:58 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"data":{"id":"bbbf362c-4911-4d34-a675-026cb5675795","url":"https://portal-kampus.contoh.test/panduan-keamanan","riskScore":10,"isSafe":true,"recommendation":"Diubah oleh Budi melalui celah IDOR (bukti sebelum mitigasi)",...,"pemilikId":"d13db918-16e7-4234-a3a7-df0c2e379a3a","indicators":[]}}
```

#### Bukti Sesudah Mitigasi (`404 Not Found` — [`docs/bukti/a01-sesudah.txt`](../bukti/a01-sesudah.txt))
Setelah `PATCH` diperbaiki memakai validasi UUID + `z.strictObject` (`lib/validation.ts`), cakupan dinamis `const cakupan = pengguna.peran === "ADMIN" ? {} : { pemilikId: pengguna.id }`, `prisma.analysis.updateMany({ where: { id: idResult.id, ...cakupan }, data: updateData })`, dan audit `catatKejadian("akses_ditolak", ...)`:

```http
HTTP/1.1 404 Not Found
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Tue, 15 Dec 2026 08:57:02 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"https://cybershield.local/problems/not-found","title":"Not Found","status":404,"detail":"Data analisis tidak ditemukan.","instance":"/api/v1/analyses/bbbf362c-4911-4d34-a675-026cb5675795"}
```

Verifikasi kontrol tidak mematahkan akses sah (`curl.exe` pada item yang sama):
- **Ani (`PENGGUNA`, pemilik sah)** dengan `.lab/ani.txt` → **`HTTP/1.1 200 OK`**
- **Admin (`ADMIN`)** dengan `.lab/admin.txt` → **`HTTP/1.1 200 OK`**

### 2.3 Keputusan Teknis Mitigasi IDOR
1. **Mengapa `updateMany` dengan `pemilikId` di klausa `where`?** `prisma.analysis.update` hanya menerima field `@unique` di klausa `where`, sehingga tidak dapat menyertakan filter `pemilikId` secara langsung dalam satu query. Menggunakan `updateMany({ where: { id, ...cakupan } })` memastikan pembatasan kepemilikan dieksekusi secara atomik di database (menghindari *race condition* TOCTOU antara pengecekan dan pembaruan) sekaligus mengembalikan `count` baris yang benar-benar berubah.
2. **Mengapa respons `404 Not Found` dan bukan `403 Forbidden`?** Mengembalikan `403` saat `id` ditemukan namun bukan milik pengguna akan memberi tahu penyerang bahwa UUID tersebut eksis di database (*existence oracle / object enumeration*). Dengan mengembalikan `404` untuk item yang tidak ada maupun milik orang lain, penyerang tidak bisa membedakan keduanya sementara server tetap mencatat detail insiden ke log internal.
3. **Mengapa `z.strictObject`?** Menolak properti asing seperti `pemilikId` atau `userId` pada body JSON dengan status `422 Unprocessable Content`, sehingga mencegah *mass assignment*.

### 2.4 Keluaran `npx vitest run tests/api/item-idor.test.ts`
Uji regresi pada `tests/api/item-idor.test.ts` mem-mock `server-only`, `next/cache`, `@/lib/dal`, dan `@/lib/prisma` untuk mengunci 4 skenario (`401` tanpa sesi, `404` Budi dengan verifikasi argumen `where: { id, pemilikId: "u-budi" }`, `200` `ADMIN` tanpa pembatasan `pemilikId`, dan `422` untuk field tak dikenal):

```text
 RUN  v3.2.7 D:/webprak/week11

stdout | tests/api/item-idor.test.ts > Uji Regresi IDOR — PATCH /api/v1/analyses/[id] (Modul 11 A01) > mengembalikan 404 ketika PENGGUNA Budi mengubah item milik Ani dan memfilter pemilikId: 'u-budi'
{"timestamp":"2026-12-22T04:07:51.241Z","service":"cybershield-app","event_type":"authz.access.denied","severity":"HIGH","outcome":"blocked","source_ip":"unknown","actor_id":"u-budi","actor_role":"guest","resource":"PATCH /api/v1/analyses/[id]","details":{"jenis":"akses_ditolak","userId":"u-budi","itemId":"bbbf362c-4911-4d34-a675-026cb5675795","rute":"PATCH /api/v1/analyses/[id]"}}

 ✓ tests/api/item-idor.test.ts (4 tests) 58ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  11:07:38
   Duration  12.99s (transform 424ms, setup 0ms, collect 7.15s, tests 58ms, environment 1ms, prepare 4.79s)
```

Verifikasi regresi gabungan pada seluruh suite API (`tests/api/item-idor.test.ts`, `tests/api/analyses.test.ts`, `tests/api/analyses-id.test.ts`, dan `tests/api/akses-analysis.test.ts`): **4/4 berkas uji lulus (29/29 test passed)**.

---

## 3. Analisis dan Mitigasi Injection (A05)

![Gambar 2. Reproduksi & Mitigasi OWASP A05: SQL Injection dan Stored XSS](./gambar/alur-mitigasi-a05-sqli-xss.svg)

### 3.1 SQL Injection (`GET /api/v1/analyses?q=`)

#### Kode Rentan Sementara (Reproduksi di `lib/layanan/analyses.ts`)
```ts
// LAB, RENTAN: interpolasi string langsung pada $queryRawUnsafe
export async function cariAnalysesAman(q: string) {
  return prisma.$queryRawUnsafe(
    `SELECT id, url, "riskScore", "isSafe", recommendation, sha256, hmac, "createdAt", "encryptedNotes", "userId", "pemilikId"
     FROM "Analysis"
     WHERE "isSafe" = true AND url ILIKE '%${q}%'
     ORDER BY "createdAt" DESC LIMIT 50`
  );
}
```

#### Payload Uji & Analisis
```bash
curl.exe -s -G --data-urlencode "q=%' OR 1=1-- " http://localhost:3000/api/v1/analyses
```
Masukan `%' OR 1=1-- ` menutup tanda kutip literal `ILIKE`, menyisipkan kondisi `OR 1=1`, dan mengomentari sisa kueri (`-- `). Karena operator `AND` memiliki prioritas lebih tinggi dibanding `OR`, klausa `WHERE` berubah menjadi `("isSafe" = true AND url ILIKE '%%') OR 1=1` yang selalu bernilai benar.

#### Bukti Sebelum Mitigasi ([`docs/bukti/a05-sql-sebelum.txt`](../bukti/a05-sql-sebelum.txt))
Seluruh **9 baris** di tabel `Analysis` ikut bocor, termasuk item `isSafe: false` milik Ani (`50cab519-5313-4b66-821c-5eb1ab0294bc`):

```json
{
  "data": [
    "... (total 9 baris, termasuk isSafe: false) ...",
    {
      "id": "50cab519-5313-4b66-821c-5eb1ab0294bc",
      "url": "http://hadiah-rahasia-internal.contoh.test/klaim-privat",
      "riskScore": 88,
      "isSafe": false,
      "recommendation": "Analisis berisiko tinggi milik Ani (isSafe: false) — harus tersembunyi dari pencarian publik aman.",
      "pemilikId": "d13db918-16e7-4234-a3a7-df0c2e379a3a"
    }
  ],
  "meta": { "page": 1, "limit": 50, "total": 9, "totalPages": 1, "hasNextPage": false, "hasPrevPage": false }
}
```

#### Kode Perbaikan (`lib/layanan/analyses.ts` & `lib/api/analyses-schema.ts`)
Diganti sepenuhnya ke query builder terparameterisasi Prisma (`findMany`) serta pembatasan panjang kata kunci `q` maksimal 50 karakter dengan Zod:

```ts
const SkemaCariAnalyses = z.string().trim().max(50);

export async function cariAnalysesAman(rawQ: string) {
  const parsed = SkemaCariAnalyses.safeParse(rawQ);
  if (!parsed.success) return [];
  const q = parsed.data;

  return prisma.analysis.findMany({
    where: {
      isSafe: true,
      ...(q
        ? {
            OR: [
              { url: { contains: q, mode: "insensitive" } },
              { recommendation: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { indicators: { orderBy: { createdAt: "asc" } } },
  });
}
```

#### Bukti Sesudah Mitigasi ([`docs/bukti/a05-sql-sesudah.txt`](../bukti/a05-sql-sesudah.txt))
Payload yang sama kini dikirim sebagai parameter literal (*prepared statement*), tidak mengubah struktur SQL, dan menghasilkan larik kosong:

```json
{"data":[],"meta":{"page":1,"limit":50,"total":0,"totalPages":0,"hasNextPage":false,"hasPrevPage":false}}
```

---

### 3.2 Stored XSS (`app/history/[id]/page.tsx`)

#### Bukti Sebelum Mitigasi (Dialog `alert(1)` — [`docs/bukti/a05-xss-sebelum.png`](../bukti/a05-xss-sebelum.png))
Saat field `analysis.recommendation` dirender sementara menggunakan `dangerouslySetInnerHTML={{ __html: analysis.recommendation }}` dan payload `<img src=x onerror=alert(1)>` disimpan ke item milik Ani (`bbbf362c-4911-4d34-a675-026cb5675795`), pembukaan halaman `http://localhost:3000/history/bbbf362c-4911-4d34-a675-026cb5675795` memicu eksekusi skrip dan memunculkan dialog `localhost:3000 menyatakan: 1`:

![Bukti Sebelum Mitigasi Stored XSS](../bukti/a05-xss-sebelum.png)

#### Kode Perbaikan & Bukti Sesudah Mitigasi
`dangerouslySetInnerHTML` telah dihapus dari `app/history/[id]/page.tsx` dan diganti kembali dengan rendering teks standar React JSX:

```tsx
<div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 leading-relaxed">
  {analysis.recommendation}
</div>
```

Verifikasi kebersihan kode terhadap seluruh direktori `app/`, `lib/`, dan `components/`:
- Pencarian pola `dangerouslySetInnerHTML|queryRawUnsafe` menghasilkan **0 temuan** (tidak ada sisa kode rentan).
- Payload `<img src=x onerror=alert(1)>` otomatis di-escape oleh React menjadi teks biasa tanpa memunculkan dialog `alert`.
- **Tangkapan layar sesudah mitigasi**: *(simpan tangkapan layar setelah memuat ulang `http://localhost:3000/history/bbbf362c-4911-4d34-a675-026cb5675795` pada [`docs/bukti/a05-xss-sesudah.png`](../bukti/a05-xss-sesudah.png))*:

![Bukti Sesudah Mitigasi Stored XSS (Tampil sebagai Teks Biasa)](../bukti/a05-xss-sesudah.png)

---

## 4. Konfigurasi dan Rantai Pasok (A02, A03)

### 4.1 Security Headers dan Content Security Policy (A02)

#### Status Aktual Konfigurasi Saat Ini
1. **Lapisan Reverse Proxy (`deploy/nginx/cybershield.conf` — Sudah Terpasang)**:
   - `server_tokens off;` menyembunyikan versi server Nginx.
   - Hanya mengizinkan `TLSv1.2` dan `TLSv1.3` serta memasang header keamanan:
     - `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`
     - `X-Content-Type-Options: nosniff`
     - `X-Frame-Options: DENY`
     - `Referrer-Policy: strict-origin-when-cross-origin`
     - `Permissions-Policy: geolocation=(), microphone=(), camera=()`
   - Terverifikasi pada [`security/tls-check.txt`](../../security/tls-check.txt) dan [`security/container-hardening.md`](../../security/container-hardening.md).
2. **Lapisan Aplikasi Next.js (`next.config.ts` — Baseline Belum Dipasang)**:
   - Saat ini `next.config.ts` baru memuat `cacheComponents: true` dan `partialPrefetching: true`.
   - Pada server pengembangan lokal `http://localhost:3000/` tanpa reverse proxy Nginx, header `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, dan `Permissions-Policy` masih **HILANG**, sedangkan `X-Powered-By: Next.js` masih tampil. Skrip `scripts/cek-header.mjs` dan `headers()` pada `next.config.ts` dijadwalkan sebagai tindak lanjut agar perlindungan header juga aktif langsung di lapisan Next.js (defense-in-depth).

#### Rancangan Isi CSP & Alasan Keputusan Teknis
Kebijakan CSP yang dirancang untuk `next.config.ts`:

```text
default-src 'self';
script-src 'self' 'unsafe-inline' [+'unsafe-eval' khusus development];
style-src 'self' 'unsafe-inline';
img-src 'self' blob: data:;
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none'
```

**Alasan Memilih CSP Statis dibandingkan CSP Berbasis Nonce:**
- **Kompatibilitas dengan Next.js 16 `cacheComponents: true`**: CSP berbasis *nonce* mengharuskan pembangkitan token acak unik per permintaan pada `proxy.ts`, yang memaksa seluruh halaman dirender secara dinamis (*dynamic rendering*) sehingga membatalkan manfaat *static/cached rendering* pada halaman publik seperti `/history` (`"use cache"`).
- **Keseimbangan Keamanan & Kompleksitas**: CSP statis sudah efektif membatasi asal skrip eksternal (`default-src 'self'`), memblokir plugin berbahaya (`object-src 'none'`), mencegah *base-tag hijacking* (`base-uri 'self'`), membatasi target formulir (`form-action 'self'`), dan mencegah *clickjacking* (`frame-ancestors 'none'`). Opsi `'unsafe-eval'` hanya diaktifkan saat `NODE_ENV === "development"` agar debugging React/Turbopack tetap berjalan dan otomatis hilang di produksi.
- **Keterbatasan yang Disadari**: Kehadiran `'unsafe-inline'` pada `script-src` berarti CSP statis belum memblokir *inline event handler*; oleh karena itu pertahanan utama terhadap XSS tetap bertumpu pada *auto-escaping* JSX tanpa `dangerouslySetInnerHTML`, sedangkan migrasi ke CSP berbasis nonce dicatat sebagai pengayaan lanjutan.

---

### 4.2 Pemeriksaan Secrets dan Audit Dependensi (A03)

#### Hasil Pemeriksaan Secrets
1. **Aturan `.gitignore`**: Memblokir `.env*` (hanya mengizinkan template `!.env.example`), `*.pem`, dan direktori cookie sesi `.lab/`.
2. **Pemeriksaan Variabel `NEXT_PUBLIC_`**: Pemindaian terhadap `.env`, `.env.local`, dan `.env.example` memastikan **0 variabel rahasia** yang diawali `NEXT_PUBLIC_` sehingga tidak ada kredensial yang tertanam ke bundel JavaScript klien saat `next build`.
3. **Audit Riwayat Git (`security/gitleaks.json` & [`security/secrets.md`](../../security/secrets.md))**: Pemindaian Gitleaks v8.30.1 terhadap 7 commit riwayat Git menghasilkan **0 True Positive leaks** (1 temuan `generic-api-key` pada `README.md:169` telah ditriase sebagai *False Positive* karena hanya contoh hex dummy dokumentasi, bukan kunci produksi).

#### Keluaran Aktual `npm audit --omit=dev --audit-level=high` & `npm audit signatures`
Keluaran langsung yang dijalankan pada repositori lokal:

```text
# npm audit --omit=dev --audit-level=high
10 vulnerabilities (2 moderate, 4 high, 4 critical)
- next (16.0.0 - 16.4.4)        : critical (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr, dll.) -> fix via --force (next@16.5.3)
- cross-spawn (7.0.0 - 7.1.0)   : critical (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) -> fix via npm audit fix
- tinypool (<=2.1.1)            : critical (GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr) -> fix via --force (vitest@5.1.2)
- effect (<=3.22.0)             : high (GHSA-7589-6fvf-x4pw, via prisma/@prisma/config) -> fix via --force (downgrade prisma@6.19.3)
- mysql2 (<=3.24.6)             : high (GHSA-f763-mv98-7rv9, via prisma) -> fix via --force (downgrade prisma@6.19.3)
- @vitest/mocker (<=4.1.11)     : moderate (GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8) -> fix via --force (vitest@5.1.2)
- semver (7.0.0 - 7.8.5)        : moderate (GHSA-rfgr-cjwv-66j6, via sharp) -> fix via npm audit fix

# npm audit signatures
audited 565 packages in 52s
565 packages have verified registry signatures
172 packages have verified attestations
```

#### Triase Temuan Dependensi

| Paket & Versi | Keparahan | Status Perbaikan | Analisis Triase & Rencana Tindak Lanjut |
| :--- | :---: | :--- | :--- |
| `next@16.3.8` | `CRITICAL` | Perlu upgrade ke `16.5.3` (`--force` / luar range semver) | **Prioritas Tinggi.** Terkait Image Optimization SVG RCE & `use cache`. Tidak dijalankan `--force` tanpa uji regresi menyeluruh karena mengubah minor/patch framework; dijadwalkan upgrade terkendali ke `next@16.5.3+` + uji `build` & `vitest`. |
| `cross-spawn@7.0.0-7.1.0` | `CRITICAL` | Dapat diperbaiki aman via `npm audit fix` | **Dapat segera ditambal** tanpa *breaking change* diikuti `npm ci` dan uji regresi. |
| `tinypool` & `@vitest/mocker` | `CRITICAL` / `MODERATE` | Perlu upgrade mayor `vitest@5.1.2` (`--force`) | Hanya aktif pada lingkungan pengujian lokal (`devDependencies` / runner test), tidak diekspos ke pengguna produksi. Upgrade mayor Vitest dijadwalkan terpisah agar tidak mematahkan suite uji yang ada. |
| `effect` & `mysql2` (via `prisma@7.10.1`) | `HIGH` | `--force` menyarankan *downgrade* ke `prisma@6.19.3` | **Ditolak untuk `--force`** karena menurunkan Prisma 7 ke Prisma 6 akan merusak konfigurasi `@prisma/adapter-pg` dan `prisma.config.ts`. Selain itu CyberShield memakai PostgreSQL (bukan MySQL), sehingga risiko `mysql2` tidak tereksploitasi langsung; menunggu patch resmi Prisma 7.x. |
| `semver` (via `sharp`) | `MODERATE` | Dapat diperbaiki aman via `npm audit fix` | Risiko ReDoS rendah; ikut tertutup saat `npm audit fix` non-breaking dijalankan. |

Selain audit npm, inventaris rantai pasok kontainer (417 komponen) juga tercatat pada SBOM CycloneDX 1.7 di [`security/evidence/container-security/sbom.cdx.json`](../../security/evidence/container-security/sbom.cdx.json) dan [`security/image-scanning.md`](../../security/image-scanning.md).

---

## 5. Autentikasi dan Log (A07, A09)

### 5.1 Autentikasi & Pembatasan Percobaan Login (A07)

#### Kondisi Aktual & Rencana Pembatasan Percobaan Login
1. **Kontrol Autentikasi Aktif (`lib/auth.ts`)**:
   - Menggunakan Better Auth `1.7.30` dengan hashing kata sandi lambat **Scrypt**, panjang minimum kata sandi 8 karakter, sesi database 7 hari, cookie `HttpOnly`, serta `role` bertipe `input: false`.
   - **Pesan Galat Seragam**: Percobaan login gagal pada `POST /api/auth/sign-in/email` untuk akun yang terdaftar (`budi@contoh.test` dengan sandi salah) maupun akun yang tidak terdaftar (`tidakada@contoh.test`) sama-sama mengembalikan status **`401 Unauthorized`** dengan pesan seragam `{"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}`, sehingga mencegah *account enumeration*.
2. **Status Rate Limiting (`rateLimit` Better Auth)**:
   - Pada konfigurasi `lib/auth.ts` saat ini, `rateLimit.enabled: true` belum diaktifkan untuk mode pengembangan (`npm run dev`), sehingga 8 percobaan login gagal beruntun terhadap `budi@contoh.test` di lingkungan lokal menghasilkan **8× `401`** (baseline sebelum aktivasi rate limiting).
   - Sebagai kontrol deteksi kompensasi, aturan **`RULE-01`** pada [`security/detection/rule-01-auth-bruteforce.yml`](../../security/detection/rule-01-auth-bruteforce.yml) mendeteksi ≥ 5 kejadian `auth.login.failed` dalam 60 detik per pasangan `(source_ip, targetEmail)` (Precision 100%, Recall 100% pada simulasi [`security/alerts-analysis.md`](../../security/alerts-analysis.md)).
   - **Alasan Keputusan Batas Rate Limit (`window: 60, max: 5`)**: Batas 5 percobaan per 60 detik pada `/sign-in/email` (sebelum menjawab **`429 Too Many Requests`** dengan header `X-Retry-After`) lebih ketat daripada bawaan Better Auth (`3 per 10 detik` = hingga 18 percobaan/menit) sehingga memperlambat serangan *credential stuffing* dan *brute-force*, namun tetap memberi ruang wajar bagi pengguna normal yang salah ketik sandi 1–2 kali. Karena penyimpanan bawaan Better Auth adalah memori (hitungan hilang saat restart dan tidak terbagi antar-instance), pada deployment produksi skala besar perlu dipindahkan ke penyimpanan terpusat seperti Redis atau reverse proxy `limit_req`.

### 5.2 Log Keamanan Terstruktur (A09)

#### Implementasi (`lib/logging/security-logger.ts`)
Fungsi `catatKejadian()` dan `logSecurityEvent()` menulis satu baris JSON terstruktur (*JSON Lines*) dengan stempel waktu UTC ISO-8601. Penggunaan `JSON.stringify` secara otomatis meng-escape karakter baris baru (`\n`, `\r`) sehingga mencegah serangan *log injection/forging*, disertai fungsi `sanitizeDetails()` yang otomatis menyensor (`[REDACTED]`) key yang cocok dengan pola `/(password|secret|token|authorization|cookie|aead|private.?key|hmac)/i`.

#### Contoh Baris Log Aktual (`akses_ditolak` & `auth.login.failed`)

1. **Baris Log `akses_ditolak`** (keluaran aktual saat uji IDOR `PATCH /api/v1/analyses/[id]` oleh `u-budi`):
```json
{"timestamp":"2026-12-22T04:07:51.241Z","service":"cybershield-app","event_type":"authz.access.denied","severity":"HIGH","outcome":"blocked","source_ip":"unknown","actor_id":"u-budi","actor_role":"guest","resource":"PATCH /api/v1/analyses/[id]","details":{"jenis":"akses_ditolak","userId":"u-budi","itemId":"bbbf362c-4911-4d34-a675-026cb5675795","rute":"PATCH /api/v1/analyses/[id]"}}
```

2. **Baris Log `login_gagal` (`auth.login.failed`)** (format terstruktur dari [`security/detection/sample-events.jsonl`](../../security/detection/sample-events.jsonl); pada integrasi hook Better Auth email perlu disamarkan via `samarkanEmail`, mis. `b***@contoh.test`):
```json
{"timestamp":"2026-12-14T15:00:00.000Z","service":"cybershield-app","event_type":"auth.login.failed","severity":"MEDIUM","outcome":"failure","source_ip":"203.0.113.45","actor_id":null,"actor_role":"guest","resource":"/api/auth/login","details":{"targetEmail":"a***@contoh.test","rute":"/sign-in/email"}}
```

#### Kebijakan Isi Log (Data yang Dicatat vs Sengaja Tidak Dicatat)

| Kategori | Field / Informasi | Alasan |
| :--- | :--- | :--- |
| **Dicatat** | `timestamp` (UTC ISO-8601), `event_type` / `jenis` (`akses_ditolak`, `login_gagal`), `severity`, `outcome`, `actor_id` / `userId`, `itemId`, `resource` / `rute`, `source_ip`, email tersamar (`b***@contoh.test`) | Cukup untuk korelasi insiden, deteksi pola serangan (`RULE-01` s.d. `RULE-04`), dan jejak audit forensik. |
| **Sengaja Tidak Dicatat** | Kata sandi mentah (`password`), isi header `Cookie`, token sesi mentah (`better-auth.session_token`, `cybershield_session`), `BETTER_AUTH_SECRET`, `AEAD_ENCRYPTION_KEY_HEX`, `HMAC_SECRET_KEY`, `DATABASE_URL`, serta alamat email lengkap tanpa penyamaran pada log gagal | Mencegah log berubah menjadi sumber kebocoran kredensial, pembajakan sesi, maupun pelanggaran privasi data pribadi (PII). |

---

## 6. Ringkasan Risiko

Tautan dokumen keamanan & tabel risiko lengkap proyek: **[`docs/keamanan.md`](../keamanan.md)** (mencakup 7 kategori OWASP Top 10:2025: `A01`, `A02`, `A03`, `A04`, `A05`, `A07`, `A09`).

![Gambar 3. Peta Risiko, Kontrol, dan Bukti Keamanan pada CyberShield](./gambar/peta-risiko-kontrol-cybershield.svg)

### 6.1 Ringkasan Evaluasi Kategori OWASP Top 10:2025

| Kategori | Ancaman pada CyberShield | Kontrol Diterapkan | Bukti Sebelum | Bukti Sesudah / Status |
| :--- | :--- | :--- | :--- | :--- |
| **A01 Broken Access Control** | Budi mengubah `Analysis` milik Ani lewat `PATCH /api/v1/analyses/[id]` | `updateMany` + `cakupan` (`ADMIN` / `pemilikId`), `z.strictObject`, respons `404` | [`a01-sebelum.txt`](../bukti/a01-sebelum.txt) (`200 OK`) | [`a01-sesudah.txt`](../bukti/a01-sesudah.txt) (`404`), `item-idor.test.ts` (`4/4` lulus) |
| **A05 Injection (SQL)** | Payload `%' OR 1=1-- ` pada `GET /api/v1/analyses?q=` membocorkan data `isSafe: false` | Prisma `findMany` (`contains`, `mode: "insensitive"`, `take: 50`) + Zod `max(50)` | [`a05-sql-sebelum.txt`](../bukti/a05-sql-sebelum.txt) (9 baris bocor) | [`a05-sql-sesudah.txt`](../bukti/a05-sql-sesudah.txt) (`"data":[]`) |
| **A05 Injection (XSS)** | Payload `<img src=x onerror=alert(1)>` pada detail analisis dieksekusi browser | Rendering teks standar JSX `{analysis.recommendation}`, 0 `dangerouslySetInnerHTML` | [`a05-xss-sebelum.png`](../bukti/a05-xss-sebelum.png) (dialog `alert(1)`) | Kode bersih (`0` temuan scan); tangkapan teks [`a05-xss-sesudah.png`](../bukti/a05-xss-sesudah.png) |
| **A02 Security Misconfiguration** | Header keamanan & CSP belum dipasang di lapisan aplikasi Next.js (`X-Powered-By` tampil di dev) | Nginx TLS 1.2/1.3 + HSTS + security headers (`deploy/nginx/cybershield.conf`) | Baseline `next.config.ts` tanpa `headers()`/`poweredByHeader: false` | **Parsial** (hardened di Nginx; pemasangan CSP & `cek-header.mjs` di Next.js menjadi tindak lanjut) |
| **A03 Supply Chain & Secrets** | Paket dependensi rentan (`next@16.3.8`, `cross-spawn`, `tinypool`) & risiko kebocoran `.env` | `.gitignore` (`.env*`, `.lab/`), Gitleaks `0` true leak, `npm audit`, 565 signatures verified, SBOM | `npm audit` (10 temuan: 4 critical, 4 high, 2 moderate) | **Tertriase** (`0` secret leak; upgrade `next` & `npm audit fix` dijadwalkan) |
| **A07 Authentication Failures** | Tebak kata sandi berulang (*brute-force*) & enumerasi akun pada login | Scrypt, cookie `HttpOnly`, pesan galat seragam, deteksi `RULE-01` | Better Auth `rateLimit` belum aktif di dev (`8× 401`) | **Parsial** (pesan seragam & `RULE-01` aktif; aktivasi `rateLimit.enabled: true` menjadi tindak lanjut) |
| **A09 Security Logging** | Percobaan akses ditolak (`IDOR`) & login gagal tidak meninggalkan jejak audit aman | `catatKejadian` & `logSecurityEvent` (JSONL UTC + redaksi sensitif) + Fluent Bit | Sebelum mitigasi `PATCH` IDOR tidak mencatat event penolakan | Log JSON `akses_ditolak` terverifikasi di Vitest + [`alerts-analysis.md`](../../security/alerts-analysis.md) |
| **A04 Cryptographic Failures** | Kebocoran catatan analis & pemalsuan laporan analisis | AES-256-GCM AEAD (AAD per UUID) + Ed25519 + Scrypt | Catatan plaintext sebelum backfill (`docs/keamanan.md`) | Terverifikasi pada [`docs/keamanan.md`](../keamanan.md) (`SIG-01..10`, `SEC-09`) |

### 6.2 Risiko yang Belum Ditutup (Open Risks)
1. **Kerentanan Dependensi `next@16.3.8` & `cross-spawn` (A03)**: Perlu menjalankan `npm audit fix` (non-breaking) dan menjadwalkan pembaruan terkendali `next` ke `16.5.3+` disertai uji regresi lengkap (`npm run build` & `npx vitest run`).
2. **CSP & `poweredByHeader: false` di Lapisan Aplikasi Next.js (A02)**: Header keamanan saat ini baru terpasang di reverse proxy Nginx (`deploy/nginx/cybershield.conf`), belum di `next.config.ts` dan belum memiliki skrip otomatis `scripts/cek-header.mjs` di CI.
3. **Rate Limiting Aktif pada Better Auth & Penyimpanan Terdistribusi (A07)**: Perlu mengaktifkan `rateLimit: { enabled: true, customRules: { "/sign-in/email": { window: 60, max: 5 } } }` dan hook `catatKejadian("login_gagal", ...)` dengan `samarkanEmail` di `lib/auth.ts`, serta merencanakan backend Redis/Nginx `limit_req` agar batas tidak hilang saat restart server.
4. **CSP Berbasis Nonce (Pengayaan A02/A05)**: Migrasi dari `'unsafe-inline'` ke CSP berbasis nonce bila kebutuhan keamanan melebihi kebutuhan *static caching*.
5. **Tangkapan Layar XSS Sesudah Mitigasi**: Perlu menyimpan hasil refresh halaman `http://localhost:3000/history/bbbf362c-4911-4d34-a675-026cb5675795` sebagai `docs/bukti/a05-xss-sesudah.png` untuk melengkapi pasangan bukti visual.

---

## 7. Catatan Pemanfaatan AI

| Aspek | Rincian |
| :--- | :--- |
| **Alat AI yang Digunakan** | **Antigravity (AI Coding Assistant)** pada lingkungan editor lokal. |
| **Perintah Utama yang Diberikan** | 1. Menjalankan tahapan praktikum Modul 11 secara berurutan (inisialisasi akun sintetis `@contoh.test`, reproduksi & mitigasi A01 IDOR beserta uji Vitest, serta reproduksi & mitigasi A05 SQL Injection dan Stored XSS) tanpa menyentuh perintah Git.<br>2. Menyusun Dokumen Teknis Modul 11 Bagian H (`docs/praktikum/modul-11.md`) beserta diagram alur SVG sesuai rubrik penilaian. |
| **Bagian yang Dibantu AI** | - Penyesuaian kode mitigasi IDOR (`app/api/v1/analyses/[id]/route.ts`, `lib/validation.ts`, `lib/logging/security-logger.ts`) dan penyusunan unit test `tests/api/item-idor.test.ts`.<br>- Implementasi fungsi pencarian aman `cariAnalysesAman` (`lib/layanan/analyses.ts`) dan pengetatan Zod `max(50)` (`lib/api/analyses-schema.ts`).<br>- Penyusunan diagram teknis SVG (`docs/praktikum/gambar/*.svg`) dan draf struktur dokumen teknis `docs/praktikum/modul-11.md`. |
| **Cara Memverifikasi Hasil AI** | 1. **Pengujian API langsung via `curl.exe`**: Memverifikasi bukti sebelum (`200 OK`) dan sesudah (`404 Not Found`) pada `docs/bukti/a01-*.txt`, serta kebocoran 9 baris vs larik kosong `[]` pada `docs/bukti/a05-sql-*.txt`.<br>2. **Pengujian otomatis Vitest**: Menjalankan `npx vitest run tests/api/item-idor.test.ts` (4/4 lulus) dan seluruh suite API terkait (29/29 lulus).<br>3. **Verifikasi manual di browser**: Membuka langsung `http://localhost:3000/history/bbbf362c-4911-4d34-a675-026cb5675795` untuk memastikan dialog `alert(1)` muncul sebelum mitigasi (`docs/bukti/a05-xss-sebelum.png`) dan memastikan `dangerouslySetInnerHTML` sudah dihapus.<br>4. **Pemindaian kode & audit dependensi aktual**: Memindai pola `dangerouslySetInnerHTML|queryRawUnsafe` (0 temuan), memeriksa variabel `NEXT_PUBLIC_` (0 temuan), serta menjalankan langsung `npm audit --omit=dev --audit-level=high` dan `npm audit signatures` agar seluruh angka dan advisory sesuai kenyataan repositori. |
