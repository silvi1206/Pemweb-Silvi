# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

Nama/NIM   : SILVIANA M GINTING / 105224001
Repositori : https://github.com/silvi1206/105224001-CyberShield.git

---

## 1. Layanan Eksternal

### a. Identitas Layanan & Ketentuan Pemakaian

- **Nama Layanan**: Open-Meteo Weather Forecast API
- **URL Dokumentasi**: https://open-meteo.com/en/docs
- **Endpoint yang Dipanggil**: `https://api.open-meteo.com/v1/forecast` (dikonfigurasi melalui variabel lingkungan `CUACA_API_URL`)
- **Parameter & Data yang Diambil**:
  - Parameter kueri: `latitude=-6.23`, `longitude=106.78`, `current=temperature_2m`, `timezone=Asia/Jakarta` (dibangun aman memakai `new URL(...)` dan `url.searchParams.set(...)`).
  - Field mentah yang diekstrak dari respons Open-Meteo: `current.temperature_2m` (angka suhu °C) dan `current.time` (stempel waktu lokal).
  - Bentuk data terstandardisasi di aplikasi (`Cuaca` di [lib/eksternal/cuaca.ts](../../lib/eksternal/cuaca.ts)): `{ suhuC: number; waktu: string }`.
- **Ketentuan Pemakaian**:
  - Open-Meteo dapat dipakai gratis tanpa API key untuk keperluan non-komersial/edukasi dengan batas penggunaan wajar dan menyertakan atribusi sumber (*"sumber Open-Meteo"* pada komponen `KartuCuaca`).
  - Apabila kelak beralih ke layanan berkunci, tersedia placeholder `# CUACA_API_KEY=` di `.env.local` dan `CUACA_API_KEY=` di `.env.example`.

### b. Variabel Lingkungan & Isi `.env.example`

Nama variabel lingkungan yang digunakan pada proyek (tanpa mencantumkan nilai rahasia apa pun):
- `DATABASE_URL`: alamat koneksi PostgreSQL pengembangan (`.env`) dan basis data uji terisolasi `produk_test` (`.env.test`).
- `CUACA_API_URL`: alamat endpoint layanan cuaca eksternal (`.env.local` mengarah ke Open-Meteo asli; `.env.test` sengaja memakai `https://api.open-meteo.invalid/v1/forecast` agar uji yang lupa melakukan *mock* langsung gagal).
- `CUACA_API_KEY`: opsional bila menggunakan layanan cuaca yang memerlukan kunci API.
- `AEAD_ENCRYPTION_KEY_HEX`, `HMAC_SECRET_KEY`, `SESSION_SECRET`, `APP_ORIGIN`, `NODE_ENV`, `PORT`: variabel aplikasi CyberShield lainnya.

Berkas `.env`, `.env.local`, dan `.env.test` terkonfirmasi diabaikan oleh [`.gitignore`](../../.gitignore) (`.env*`), sedangkan [`.env.example`](../../.env.example) tetap dilacak berkat baris `!.env.example`.

Isi [`.env.example`](../../.env.example):

```env
# Template Environment Variables CyberShield (hanya nama variabel, tanpa nilai rahasia)
DATABASE_URL=
CUACA_API_URL=
CUACA_API_KEY=
AEAD_ENCRYPTION_KEY_HEX=
HMAC_SECRET_KEY=
SESSION_SECRET=
APP_ORIGIN=
NODE_ENV=
PORT=
```

### c. Timeout, Validasi, dan Fallback

Implementasi wrapper sisi server berada di [lib/eksternal/cuaca.ts](../../lib/eksternal/cuaca.ts) (diawali `import "server-only";`) dan Route Handler proxy di [app/api/v1/cuaca/route.ts](../../app/api/v1/cuaca/route.ts):

- **Timeout**: Permintaan `fetch` dibatasi menggunakan `AbortSignal.timeout(3000)` (3 detik) agar layanan eksternal yang lambat tidak menggantung server.
- **Validasi Respons**:
  1. Memeriksa `res.ok`; bila gagal, mencatat `console.error("cuaca: status", res.status)` lalu mengembalikan `null`.
  2. Memvalidasi struktur JSON dengan Zod `skemaCuaca.safeParse(data)` (`{ current: { time: z.string(), temperature_2m: z.number() } }`); bila format berubah, mencatat `console.error("cuaca: format respons berubah")` lalu mengembalikan `null`.
- **Fallback (Fail-Safe)**:
  - Seluruh galat jaringan/DNS/timeout ditangkap di blok `catch` (`console.error("cuaca: gagal", namaGalat)`) dan fungsi `ambilCuaca()` selalu mengembalikan `null` tanpa pernah melempar galat.
  - Pada endpoint `GET /api/v1/cuaca`, hasil `null` dipetakan ke **`503 Service Unavailable`** berformat **Problem Details RFC 9457** (`Content-Type: application/problem+json`) memakai `problemResponse(...)` dari [lib/api/problem.ts](../../lib/api/problem.ts), sedangkan hasil sukses mengembalikan `200 OK` dengan header `Cache-Control: no-store`.
  - Pada antarmuka halaman katalog ([components/KartuCuaca.tsx](../../components/KartuCuaca.tsx)), hasil `null` menampilkan pesan degradasi sebagian (`<p role="status">`) agar katalog tetap dapat dipakai.

### d. Keluaran `curl -i` untuk `200` dan `503`

#### Respons `200 OK` (alamat asli `https://api.open-meteo.com/v1/forecast`)

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Thu, 10 Dec 2026 02:32:40 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":31.2,"waktu":"2026-12-10T09:30"}
```

#### Respons `503 Service Unavailable` (alamat uji gagal `https://api.open-meteo.invalid/v1/forecast`)

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Thu, 10 Dec 2026 02:33:31 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"https://cybershield.local/problems/service-unavailable","title":"Service Unavailable","status":503,"detail":"Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat.","instance":"/api/v1/cuaca"}
```

Log server saat layanan eksternal gagal dihubungi:

```text
cuaca: gagal TypeError
 GET /api/v1/cuaca 503 in 523ms (next.js: 326ms, application-code: 197ms)
```

---

## 2. Strategi Cache

### a. Konfigurasi [next.config.ts](../../next.config.ts)

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
```

### b. Tabel Data Bersama vs Data Dinamis / Per Pengguna

| Sumber Data / Komponen | Jenis Data | Strategi Cache | Profil `cacheLife` | `cacheTag` | Fungsi Pembatalan / Pembaruan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `daftarAnalysesPublik()` ([lib/layanan/analyses.ts](../../lib/layanan/analyses.ts)) di halaman `/history` | Data bersama (katalog daftar `Analysis` publik tanpa `encryptedNotes`) | `"use cache"` (Cache Components) | `"hours"` | `"analyses"` | `revalidateTag("analyses", "max")` pada Route Handler `POST`, `PATCH`, `DELETE` `/api/v1/analyses/**` |
| `Footer` ([components/Footer.tsx](../../components/Footer.tsx)) | Data bersama (tahun hak cipta di `RootLayout`) | `"use cache"` | `"days"` | *(tidak memerlukan tag)* | Revalidasi berbasis waktu (`days`) |
| `KartuCuaca` ([components/KartuCuaca.tsx](../../components/KartuCuaca.tsx)) & `GET /api/v1/cuaca` | Data real-time eksternal (tidak di-cache) | Dinamis di dalam `<Suspense>` + header `Cache-Control: no-store` | *(tidak di-cache)* | *(tidak ada)* | Diambil ulang setiap permintaan |
| Sesi pengguna (`Navbar`, `getAuthContext()`, Server Actions RBAC) | Data per pengguna (*per-user*) | Tidak di-cache di `"use cache"` (dibaca dinamis per sesi cookie di PostgreSQL; `<Navbar />` dibungkus `<Suspense>`) | *(tidak di-cache)* | *(tidak ada)* | Validasi langsung ke tabel `Session` PostgreSQL |

### c. Hasil Pengamatan Empat Waktu `"Data diambil pukul"` di Halaman `/history`

Pengamatan dilakukan pada halaman `http://localhost:3000/history` dengan mutasi `PATCH /api/v1/analyses/{id}` (mengubah `riskScore`):

| Tahap Pengamatan | Waktu `"Data diambil pukul ... WIB"` | Nilai `riskScore` yang Tampil | Catatan |
| :--- | :--- | :--- | :--- |
| 1. Muat awal & muat ulang 1–3 (sebelum `PATCH`) | [ISI: HH.MM.SS WIB] | [ISI: mis. 95%] | Waktu tetap sama pada 3 kali muat ulang (hit cache `hours`) |
| 2. Muat ulang ke-1 tepat setelah `PATCH` | [ISI: HH.MM.SS WIB] | [ISI: mis. 95% (masih data lama)] | Semantik *stale-while-revalidate* dari `revalidateTag("analyses", "max")` menyajikan data lama sembari memicu regenerasi di latar belakang |
| 3. Muat ulang ke-2 (1–2 detik setelah muat ulang ke-1) | [ISI: HH.MM.SS WIB] | [ISI: mis. 88% (data baru)] | Menampilkan hasil regenerasi cache terbaru dan stempel waktu baru |
| 4. Muat ulang ke-3 setelah data baru terbentuk (atau pasca-kembalikan nilai awal) | [ISI: HH.MM.SS WIB] | [ISI: nilai riskScore yang tampil] | [ISI: Catatan apakah waktu stabil kembali dari cache baru] |

---

## 3. Kondisi Antarmuka

Halaman daftar analisis CyberShield ([app/history/page.tsx](../../app/history/page.tsx)) menangani tiga kondisi antarmuka melalui [app/history/loading.tsx](../../app/history/loading.tsx), `<Suspense>` pada [components/KartuCuaca.tsx](../../components/KartuCuaca.tsx), dan [app/history/error.tsx](../../app/history/error.tsx):

### a. Kondisi Memuat (`loading.tsx` & Fallback `<Suspense>`)
- Kerangka `<main aria-busy="true">` dengan `<span className="sr-only">Memuat katalog…</span>`, placeholder `animate-pulse` sesuai struktur kartu `/history`, serta fallback `"Memuat suhu kampus…"` khusus blok cuaca.
- **Tangkapan Layar**: [ISI: Sisipkan tautan/gambar tangkapan layar kondisi memuat di sini]

### b. Kondisi Sebagian (*Partial Failure* Layanan Cuaca)
- Saat `CUACA_API_URL` diarahkan sementara ke domain `.invalid`, daftar analisis dari cache tetap tampil penuh, sementara area cuaca menampilkan `<p role="status">` berbingkai amber: *"Data suhu kampus belum tersedia. Katalog tetap dapat digunakan."*
- **Tangkapan Layar**: [ISI: Sisipkan tautan/gambar tangkapan layar kondisi sebagian di sini]

### c. Kondisi Galat (`error.tsx`) dan Pemulihan (`retry()`)
- Saat halaman melempar galat (`throw new Error("uji error.tsx")`), batas galat [app/history/error.tsx](../../app/history/error.tsx) merender `<main role="alert">` berjudul **"Katalog gagal dimuat"**, pesan *"Periksa koneksi Anda, lalu coba lagi."*, dan tombol **"Coba lagi"** yang memanggil `retry()` (serta mencatat `console.error("galat katalog", error.digest)`).
- **Tangkapan Layar Kondisi Galat**: [ISI: Sisipkan tautan/gambar tangkapan layar tampilan `error.tsx` setelah menutup dev overlay]
- **Tangkapan Layar Setelah Menekan "Coba lagi"**: [ISI: Sisipkan tautan/gambar tangkapan layar halaman `/history` pulih kembali]

---

## 4. Pengujian API

Konfigurasi pengujian menggunakan [vitest.config.mts](../../vitest.config.mts) (`environment: "node"`, `include: ["tests/**/*.test.ts"]`, `env: loadEnv(mode, process.cwd(), "")`, `fileParallelism: false`, `unstubGlobals: true`) yang secara otomatis memuat `.env.test` sehingga seluruh uji basis data berjalan pada **`produk_test`**.

### a. Isolasi Basis Data Uji

- Jumlah baris tabel `Analysis` di basis data pengembangan (`cybershield`) **sebelum uji**: **`7`**
- Jumlah baris tabel `Analysis` di basis data pengembangan (`cybershield`) **sesudah uji**: **`7`** *(tidak berubah)*
- Jumlah baris tabel `Analysis` di basis data uji (`produk_test`) sesudah uji: **`1`** *(data sintetis uji)*

### b. Tabel Kasus Uji (24 Kasus dari 4 Berkas Uji)

Status dan header harapan untuk pengujian endpoint HTTP diturunkan langsung dari kontrak [docs/api/openapi.yaml](../api/openapi.yaml), sedangkan nilai harapan untuk pengujian unit `ambilCuaca()` mengikuti spesifikasi wrapper pada [lib/eksternal/cuaca.ts](../../lib/eksternal/cuaca.ts):

| No | Endpoint / Modul | Skenario Uji | Status/Nilai Harapan | Hasil |
| :-: | :--- | :--- | :---: | :---: |
| 1 | `GET /api/v1/analyses` | Ambil daftar koleksi (1 data sintetis + metadata paginasi) | `200` (`application/json`) | **Lulus** |
| 2 | `GET /api/v1/analyses?batas=500` | Query `batas` melebihi maksimum (`50`) | `400` (`application/problem+json`) | **Lulus** |
| 3 | `GET /api/v1/analyses?isSafe=mungkin` | Query `isSafe` di luar pilihan `"true"` \| `"false"` | `400` (`application/problem+json`) | **Lulus** |
| 4 | `GET /api/v1/analyses?sortBy=tidakAda` | Query `sortBy` di luar enum `createdAt` \| `riskScore` \| `url` | `400` (`application/problem+json`) | **Lulus** |
| 5 | `POST /api/v1/analyses` | Payload valid + header `Location` UUID + `revalidateTag("analyses", "max")` | `201` + `Location` | **Lulus** |
| 6 | `POST /api/v1/analyses` | Body JSON rusak (`"{json-rusak"`), tanpa `revalidateTag` | `400` (`application/problem+json`) | **Lulus** |
| 7 | `POST /api/v1/analyses` | Field wajib kosong (`recommendation`, `sha256`, `hmac`), tanpa `revalidateTag` | `422` (`application/problem+json`) | **Lulus** |
| 8 | `POST /api/v1/analyses` | Protokol `url` `ftp://` & `riskScore: 150` di luar rentang, tanpa `revalidateTag` | `422` (`application/problem+json`) | **Lulus** |
| 9 | `POST /api/v1/analyses` | Field tak dikenal (`additionalProperties: false`), tanpa `revalidateTag` | `422` (`application/problem+json`) | **Lulus** |
| 10 | `GET /api/v1/analyses/{id}` | Ambil detail berdasarkan UUID yang ada | `200` (`application/json`) | **Lulus** |
| 11 | `GET /api/v1/analyses/{id}` | Format parameter `id` bukan UUID (`"bukan-uuid"`) | `400` (`application/problem+json`) | **Lulus** |
| 12 | `GET /api/v1/analyses/{id}` | UUID valid tidak ditemukan (`00000000-0000-4000-8000-000000000000`) | `404` (`application/problem+json`) | **Lulus** |
| 13 | `PATCH /api/v1/analyses/{id}` | Pembaruan parsial valid + `revalidateTag("analyses", "max")` | `200` (`application/json`) | **Lulus** |
| 14 | `PATCH /api/v1/analyses/{id}` | Body kosong `{}` melanggar `minProperties: 1`, tanpa `revalidateTag` | `422` (`application/problem+json`) | **Lulus** |
| 15 | `PATCH /api/v1/analyses/{id}` | UUID valid tidak ditemukan (`P2025`), tanpa `revalidateTag` | `404` (`application/problem+json`) | **Lulus** |
| 16 | `DELETE /api/v1/analyses/{id}` | Hapus record tanpa relasi + `revalidateTag`, lalu `GET` ulang ID sama | `204` lalu `404` | **Lulus** |
| 17 | `DELETE /api/v1/analyses/{id}` | Hapus UUID valid tidak ditemukan, tanpa `revalidateTag` | `404` (`application/problem+json`) | **Lulus** |
| 18 | `DELETE /api/v1/analyses/{id}` | Hapus record yang masih memiliki relasi `AnalysisIndicator`, tanpa `revalidateTag` | `409` (`application/problem+json`) | **Lulus** |
| 19 | `ambilCuaca()` (unit) | Respons Open-Meteo valid → `{ suhuC: 31.2, waktu: "2026-10-16T15:30" }` & URL memuat `current=temperature_2m` | Nilai valid | **Lulus** |
| 20 | `ambilCuaca()` (unit) | Layanan eksternal membalas status `503` | `null` | **Lulus** |
| 21 | `ambilCuaca()` (unit) | Format respons berubah `{ current: { temp: "panas" } }` | `null` | **Lulus** |
| 22 | `ambilCuaca()` (unit) | `fetch` melempar `DOMException("habis", "TimeoutError")` | `null` (tidak melempar) | **Lulus** |
| 23 | `GET /api/v1/cuaca` | `ambilCuaca` mengembalikan data tiruan + header `Cache-Control: no-store` | `200` + `no-store` | **Lulus** |
| 24 | `GET /api/v1/cuaca` | `ambilCuaca` mengembalikan `null` | `503` (`application/problem+json`) | **Lulus** |

### c. Keluaran Terbaru `npm run test:run` dan Lint

#### Keluaran `npm run test:run`

```text
> silpi-produk@0.1.0 test:run
> vitest run


 RUN  v3.2.7 D:/Project CyberShield/cybershield

 ✓ tests/api/analyses.test.ts (9 tests) 585ms
   ✓ Route Handler /api/v1/analyses > GET /api/v1/analyses mengembalikan 200 dengan 1 data sintetis dan metadata paginasi  496ms
 ✓ tests/api/analyses-id.test.ts (9 tests) 493ms
   ✓ Route Handler /api/v1/analyses/[id] > GET /api/v1/analyses/[id] mengembalikan 200 untuk UUID yang ada  342ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 23ms
 ✓ tests/api/cuaca.test.ts (2 tests) 14ms

 Test Files  4 passed (4)
      Tests  24 passed (24)
   Start at  10:06:23
   Duration  4.88s (transform 287ms, setup 0ms, collect 1.97s, tests 1.11s, environment 1ms, prepare 618ms)
```

#### Keluaran `npx @redocly/cli lint docs/api/openapi.yaml`

```text
validating docs\api\openapi.yaml using lint rules for api 'main'...
[1] docs\api\openapi.yaml:226:7 at #/paths/~1cuaca/get/responses

Operation must have at least one `4XX` response.

docs\api\openapi.yaml: validated in 143ms

Woohoo! Your API description is valid. 🎉
You have 1 warning.
```

*(Catatan: `npx @redocly/cli lint docs/api/openapi.yaml` valid dengan exit code `0`, tetapi masih menyisakan 1 warning `operation-4xx-response` pada `/cuaca`. Sementara itu, pemeriksaan kode `npx tsc --noEmit` lulus dengan 0 error dan ESLint `npm run lint` lulus dengan 0 error dan 0 warning.)*

### d. Tautan Koleksi Postman

- **Koleksi Postman**: [ISI: Tautan koleksi Postman atau lokasi berkas JSON ekspor koleksi Postman]

### e. Bukti Uji Mutasi (Sebelum dan Sesudah)

Untuk memastikan pengujian benar-benar sensitif terhadap pelanggaran kontrak OpenAPI, kode validasi `POST /api/v1/analyses` ([app/api/v1/analyses/route.ts](../../app/api/v1/analyses/route.ts)) diubah sementara dari `status: 422` menjadi `status: 400`:

#### Saat Mutasi Aktif (`status: 400` — Harusnya Gagal)

```text
 × Route Handler /api/v1/analyses > POST /api/v1/analyses menolak 'field wajib kosong' dengan status 422 tanpa revalidateTag 15ms
   → expected 400 to be 422 // Object.is equality

FAIL  tests/api/analyses.test.ts > Route Handler /api/v1/analyses > POST /api/v1/analyses menolak 'field wajib kosong' dengan status 422 tanpa revalidateTag
AssertionError: expected 400 to be 422 // Object.is equality

- Expected
+ Received

- 422
+ 400

Test Files  1 failed | 3 passed (4)
     Tests  3 failed | 21 passed (24)
```

#### Setelah Mutasi Dikembalikan (`status: 422` — Seluruh Uji Lulus)

```text
 Test Files  4 passed (4)
      Tests  24 passed (24)
```

---

## 5. Keputusan Teknis

1. **Alasan Memilih Profil `cacheLife("hours")` pada `daftarAnalysesPublik()`**:
   - Daftar riwayat analisis publik (`Analysis`) pada halaman `/history` dibaca jauh lebih sering dibandingkan frekuensi perubahannya, namun tetap tidak bersifat permanen seperti dokumen statis. Profil `"hours"` memberi keseimbangan antara efisiensi query PostgreSQL dan kesegaran periodik otomatis, sambil tetap mendukung pembaruan sesuai permintaan (*on-demand*) melalui tag `"analyses"`.
2. **Alasan Memilih `revalidateTag("analyses", "max")` dan Bukan `{ expire: 0 }` (maupun `updateTag`)**:
   - `updateTag` di Next.js 16 hanya diperbolehkan di dalam Server Action, bukan di Route Handler; sementara pemanggilan `revalidateTag` satu argumen sudah usang (*deprecated*).
   - Profil `"max"` menerapkan semantik *stale-while-revalidate*: pengguna pertama setelah mutasi tidak diblokir menunggu query ulang database, melainkan langsung dilayani dari salinan cache yang ada sementara regenerasi berlangsung di latar belakang. Sebaliknya, `{ expire: 0 }` memaksa permintaan berikutnya memblokir (*cache miss*) sehingga menaikkan latensi ekor (*tail latency*) bagi pengunjung katalog publik.
3. **Alasan Memilih Teknik Tiruan (`vi.mock` & `vi.stubGlobal`)**:
   - `vi.mock("next/cache", ...)` digunakan pada uji Route Handler `analyses` karena `revalidateTag` bergantung pada konteks penyimpanan internal Next.js yang tidak aktif di Vitest, sekaligus memungkinkan verifikasi argumen `("analyses", "max")` dan memastikan `revalidateTag` tidak dipanggil pada cabang galat.
   - `vi.mock("server-only", () => ({}))` dipakai pada uji unit `ambilCuaca()` agar modul `lib/eksternal/cuaca.ts` dapat diimpor di Node/Vitest tanpa memicu guard bundler Next.js.
   - `vi.stubGlobal("fetch", vi.fn(fn))` dipakai untuk menyuntikkan respons simulasi Open-Meteo (valid, `503`, skema rusak, dan `TimeoutError`) pada `globalThis.fetch` dengan pembersihan otomatis via `unstubGlobals: true`, sedangkan `vi.mock("@/lib/eksternal/cuaca", ...)` mengisolasi Route Handler `/api/v1/cuaca` dari detail HTTP kliennya. Dengan demikian, tidak ada satu pun uji otomatis yang menghubungi jaringan eksternal asli (diperkuat oleh `CUACA_API_URL` berdomain `.invalid` pada `.env.test`).

---

## 6. Kendala dan Penyelesaian

1. **Peringatan `blocking-route` / Cache Components saat `cacheComponents: true` Diaktifkan**:
   - *Kendala*: Setelah `cacheComponents: true` dan `partialPrefetching: true` diaktifkan di `next.config.ts`, dev server melaporkan 5 peringatan pada beberapa rute: `new Date().getFullYear()` di [components/Footer.tsx](../../components/Footer.tsx) (`blocking-prerender-current-time`), `usePathname()` di [components/Navbar.tsx](../../components/Navbar.tsx) (`blocking-prerender-client-hook`), serta akses `params`/operasi asinkron tanpa batas `<Suspense>` di `/history/[id]`, `/analyze/[id]`, dan `/latihan-routing/[id]`.
   - *Penyelesaian*: `Footer` dijadikan `async` component dengan `"use cache"` + `cacheLife("days")`, `<Navbar />` di [app/layout.tsx](../../app/layout.tsx) dibungkus `<Suspense>`, dan ditambahkan berkas `loading.tsx` pada ketiga segmen detail tersebut. Pemeriksaan ulang pada seluruh 10 rute menghasilkan **0 peringatan**.
2. **Konflik Berkas Konfigurasi `vitest.config.ts` Lama vs `vitest.config.mts`**:
   - *Kendala*: Repositori sebelumnya sudah memiliki `vitest.config.ts` (dari Milestone 2) yang tidak memuat `.env.test` dan memiliki prioritas pemuatan lebih tinggi daripada `vitest.config.mts`.
   - *Penyelesaian*: `vitest.config.ts` lama dihapus dan digantikan penuh oleh [vitest.config.mts](../../vitest.config.mts) dengan `loadEnv(mode, process.cwd(), "")`, `include: ["tests/**/*.test.ts"]`, dan pengaman `assertTestDatabase()` di `beforeEach` agar mustahil menyentuh basis data pengembangan `cybershield`.
3. **Kunci Enkripsi AEAD pada Lingkungan Uji Terisolasi**:
   - *Kendala*: Endpoint `POST /api/v1/analyses` mengenkripsi `encryptedNotes` memakai `AEAD_ENCRYPTION_KEY_HEX` (`lib/crypto/aead.ts`).
   - *Penyelesaian*: Menambahkan kunci dummy khusus uji pada `.env.test` (tidak di-commit) sehingga pengujian tetap terisolasi penuh dari kunci pengembangan di `.env`.
4. **Peringatan `operation-4xx-response` pada Redocly CLI**:
   - *Kendala*: `npx @redocly/cli lint docs/api/openapi.yaml` menghasilkan 1 warning pada `/cuaca` karena tidak ada respons `4XX`.
   - *Penyelesaian*: Dipertahankan tanpa respons `4XX` fiktif karena `GET /api/v1/cuaca` tidak menerima parameter dan hanya mengembalikan `200` atau `503`; dokumen tetap valid (exit code `0`).
5. **Kendala Pribadi Tambahan**:
   - [ISI: Kendala pribadi yang Anda temui saat pengamatan browser/Postman/praktikum dan cara Anda menyelesaikannya]

---

## 7. Catatan Pemanfaatan AI

- **Alat / Agent yang Digunakan**: **Antigravity** (Google DeepMind Coding Assistant).
- **Ringkasan Perintah Utama yang Diberikan per Bagian**:
  1. *Penelaahan Awal*: Mempelajari struktur proyek CyberShield, memetakan nama entitas asli (`Analysis` & `AnalysisIndicator`), helper Problem Details (`problemResponse`), skema OpenAPI (`docs/api/openapi.yaml`), serta menyiapkan branch `praktikum/modul-09`.
  2. *Persiapan*: Memeriksa 5 endpoint Modul 8 (`npx tsc --noEmit`), memasang `server-only`, `vitest`, `vite`, `vite-tsconfig-paths`, dan `dotenv-cli`, membuat basis data uji terpisah `produk_test`, menulis `.env.test`, menambahkan skrip `db:test`, menjalankan migrasi dan `prisma generate`, serta memastikan `.env.test` terabaikan `.gitignore`.
  3. *Bagian 1*: Menyiapkan `.env.local`, `.env.example`, dan `!.env.example` di `.gitignore`; membuat `lib/eksternal/cuaca.ts` dan `app/api/v1/cuaca/route.ts`; memperbarui `docs/api/openapi.yaml`; memverifikasi skenario `curl -i` `200` dan `503` (domain `.invalid`), linting Redocly, serta mencatat bukti ke `notes/modul-09-bukti.md`.
  4. *Bagian 2*: Mengaktifkan `cacheComponents: true` dan `partialPrefetching: true` di `next.config.ts` serta membereskan seluruh peringatan `blocking-route`; membuat `lib/layanan/analyses.ts` (`daftarAnalysesPublik` dengan `"use cache"`, `cacheLife("hours")`, `cacheTag("analyses")`), memperbarui `app/history/page.tsx` dengan stempel waktu WIB, menambahkan `revalidateTag("analyses", "max")` di `POST`/`PATCH`/`DELETE`, dan menyiapkan panduan pengamatan manual browser + `curl PATCH`.
  5. *Bagian 3*: Membuat `components/KartuCuaca.tsx`, memasangnya di `app/history/page.tsx` dengan `<Suspense>` terpisah, serta membuat `app/history/loading.tsx` dan `app/history/error.tsx` (menggunakan prop `retry`).
  6. *Bagian 4 & 5*: Membuat `vitest.config.mts`, menyusun tabel rencana uji dari `docs/api/openapi.yaml`, menulis 24 uji otomatis pada 4 berkas uji (`tests/api/analyses.test.ts`, `tests/api/analyses-id.test.ts`, `tests/eksternal/cuaca.test.ts`, `tests/api/cuaca.test.ts`), memverifikasi isolasi DB `cybershield` vs `produk_test`, melakukan uji mutasi `422` → `400` lalu mengembalikannya, dan menjalankan seluruh verifikasi akhir.
  7. *Dokumen Teknis*: Menyusun `docs/praktikum/modul-09.md` berdasarkan kode, hasil perintah terbaru, dan `notes/modul-09-bukti.md` dengan penanda `[ISI: ...]` untuk bagian yang harus dilengkapi manual oleh mahasiswa.
- **Bagian yang Digunakan**: Struktur dan implementasi `lib/eksternal/cuaca.ts`, `app/api/v1/cuaca/route.ts`, `lib/layanan/analyses.ts`, `components/KartuCuaca.tsx`, `app/history/page.tsx`, `app/history/HistoryListClient.tsx`, `app/history/loading.tsx`, `app/history/error.tsx`, penyesuaian `next.config.ts`, `app/layout.tsx`, `components/Footer.tsx`, `vitest.config.mts`, keempat berkas uji di `tests/`, pembaruan `docs/api/openapi.yaml`, serta draf dokumen teknis ini.
- **Cara Memverifikasi**:
  1. Pemeriksaan tipe TypeScript: `npx tsc --noEmit` (**0 error**).
  2. Pemeriksaan linter kode: `npm run lint` (**0 error, 0 warning**).
  3. Validasi kontrak OpenAPI: `npx @redocly/cli lint docs/api/openapi.yaml` (**valid, exit code 0, masih terdapat 1 warning `operation-4xx-response` pada `/cuaca`**).
  4. Pengujian otomatis & uji mutasi: `npm run test:run` (**4 berkas, 24/24 uji lulus**; uji mutasi `422` → `400` terverifikasi gagal dengan `expected 400 to be 422` lalu kembali lulus penuh setelah dikembalikan).
  5. Verifikasi isolasi basis data: pemeriksaan jumlah baris tabel `Analysis` di DB pengembangan `cybershield` sebelum (`7`) dan sesudah (`7`) pengujian.
  6. Pengujian langsung dev server (`http://localhost:3000`): `curl -i /api/v1/cuaca` (`200` dan `503`), pemeriksaan seluruh 10 rute (**0 peringatan `blocking-route`**), serta verifikasi manual browser untuk cache dan 3 kondisi UI.
