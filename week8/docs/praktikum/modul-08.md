# Dokumen Teknis Modul 8 – RESTful API dengan Route Handlers

Nama/NIM   : [Isi Nama Lengkap] / 105224001
Repositori : https://github.com/silvi1206/105224001-CyberShield

---

## 1. Daftar Endpoint

Resource utama pada aplikasi **CyberShield** adalah **`Analysis`** (`prisma.analysis`, hasil analisis keamanan URL) yang memiliki relasi 1-ke-banyak (*one-to-many*) dengan **`AnalysisIndicator`** (`prisma.analysisIndicator`).

> **Catatan Referensi Kebutuhan**: File `docs/kebutuhan.md` belum tersedia pada repositori ini, sehingga kolom kebutuhan dipetakan ke kebutuhan fungsional pada [README.md](../../README.md) (Milestone 2: *URL Security Analyzer* & *Relational History / Full CRUD Management*).

| No | Metode | Path | Kebutuhan (`README.md` / Pengganti `docs/kebutuhan.md`) | Kode Status yang Mungkin |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/api/v1/analyses` | F-01: Menampilkan daftar riwayat analisis URL dengan filter, pencarian, pengurutan, dan paginasi | `200`, `400`, `500` |
| 2 | `POST` | `/api/v1/analyses` | F-02: Menyimpan hasil analisis URL baru (beserta indikator opsional dan catatan terenkripsi AEAD) | `201` (+ header `Location`), `400`, `409`, `422`, `500` |
| 3 | `GET` | `/api/v1/analyses/{id}` | F-03: Membaca detail satu record analisis URL berdasarkan UUID beserta indikatornya | `200`, `400`, `404`, `500` |
| 4 | `PATCH` | `/api/v1/analyses/{id}` | F-04: Memperbarui sebagian atribut analisis URL (skor risiko, rekomendasi, status aman, catatan) | `200`, `400`, `404`, `409`, `422`, `500` |
| 5 | `DELETE` | `/api/v1/analyses/{id}` | F-05: Menghapus record analisis URL yang tidak memiliki relasi indikator terkait | `204`, `400`, `404`, `409`, `500` |
| 6 | `GET` | `/api/v1/analyses/{id}/indicators` | F-06: Membaca daftar indikator keamanan (`AnalysisIndicator`) yang berelasi dengan suatu analisis | `200`, `400`, `404`, `500` |

*Metode `PUT` sengaja tidak diimplementasikan sehingga permintaan `PUT /api/v1/analyses/{id}` mengembalikan `405 Method Not Allowed` dan `OPTIONS` mengembalikan header `allow: DELETE, GET, HEAD, OPTIONS, PATCH`.*

---

## 2. Implementasi Route Handler dan Validasi

### a. Struktur Folder `app/api/v1` dan Isi `lib/api/problem.ts`

```text
app/api/v1/
└── analyses/
    ├── route.ts                     # GET (koleksi + filter + paginasi transaksi) & POST (create 201 + Location)
    └── [id]/
        ├── route.ts                 # GET (detail), PATCH (parsial), DELETE (count relasi + delete 204/409)
        └── indicators/
            └── route.ts             # GET (relasi AnalysisIndicator milik Analysis [id] + paginasi transaksi)

lib/api/
├── analyses-schema.ts               # Skema Zod body, path ID (UUID), dan query (halaman/batas/filter)
└── problem.ts                       # Helper Problem Details RFC 9457 (application/problem+json)
```

Ringkasan isi [lib/api/problem.ts](../../lib/api/problem.ts):
- `PROBLEM_CONTENT_TYPE = "application/problem+json"` dan konstanta URI `PROBLEM_TYPES` (`invalid-json`, `invalid-parameter`, `validation-error`, `unauthorized`, `forbidden`, `not-found`, `conflict`, `internal-error`).
- `problemResponse(problem)`: membentuk `NextResponse` dengan header `Content-Type: application/problem+json` dan field standar RFC 9457 (`type`, `title`, `status`, `detail`, `instance`, serta extension `errors`).
- `readJsonBody(request, instance)`: mem-parsing JSON body secara aman; bila JSON rusak mengembalikan `400` (`invalidJsonProblem`).
- `parseAnalysisId(rawId, instance)`: memvalidasi parameter path `{id}` dengan `analysisIdSchema` (UUID v4 sesuai `@db.Uuid` pada `prisma/schema.prisma`); bila gagal mengembalikan `400` (`invalidParameterProblem`).
- `validationProblem(zodError, options)`: mengonversi `ZodError.issues` menjadi array `{ field, message, code }` dengan status default `422` (untuk validasi isi body) atau `400` (untuk parameter kueri).
- `notFoundProblem` (`404`), `conflictProblem` (`409`), `internalServerProblem` (`500`), serta `prismaErrorToProblem(error, instance)` yang memetakan kode Prisma `P2025` → `404`, `P2002` → `409`, dan `P2003` → `422` (atau `409` secara eksplisit pada `DELETE`).

### b. Skema Zod yang Dipakai ([lib/api/analyses-schema.ts](../../lib/api/analyses-schema.ts))

Skema API v1 menggunakan ulang skema lama dari [lib/validation.ts](../../lib/validation.ts) (`uuidSchema`, `createAnalysisSchema`, `updateAnalysisSchema`) agar form dan Server Actions eksisting tetap berfungsi tanpa perubahan:

1. **Parameter Path (`analysisIdSchema` / `analysisIdParamSchema`)**:
   - Menggunakan ulang `uuidSchema` (`z.string().uuid(...)`) sesuai tipe ID aktual `String @id @default(uuid()) @db.Uuid`.
2. **Parameter Kueri (`listAnalysesQuerySchema` & `listIndicatorsQuerySchema`)**:
   - Menggunakan `.strict()` agar parameter tak dikenal ditolak (`400`).
   - Paginasi: `halaman` / `page` (bilangan bulat `>= 1`, default `1`), `batas` / `limit` (bilangan bulat `1..50`, default `10` untuk analisis dan `20` untuk indikator).
   - Filter koleksi `Analysis`: `isSafe` (`"true" | "false"`), `minRiskScore` & `maxRiskScore` (`0..100` dengan validasi `.refine` `minRiskScore <= maxRiskScore`), `q` (string `1..200`), `sortBy` (`createdAt | riskScore | url`), `sortOrder` (`asc | desc`).
   - Filter relasi `AnalysisIndicator`: `type` (string `1..50`), `isAlert` (`"true" | "false"`).
3. **Body `POST` (`createAnalysisApiSchema`)**:
   - `createAnalysisSchema.strict()` — mewajibkan `url` (`http://` atau `https://`), `riskScore` (`0..100`), `isSafe`, `recommendation` (`1..1000`), `sha256` (`1..128`), `hmac` (`1..128`), serta opsional `encryptedNotes` (`string | null`, maks. 2000) dan `indicators` (array).
4. **Body `PATCH` (`patchAnalysisApiSchema`)**:
   - Menggunakan ulang `updateAnalysisSchema` — seluruh field bersifat opsional, `.strict()`, dan memiliki `.refine((data) => Object.keys(data).length > 0)` sehingga body kosong `{}` ditolak.

### c. Aturan Pemetaan Hasil ke Kode Status

| Kode Status | Kondisi Pemicu di Route Handler |
| :---: | :--- |
| **`200 OK`** | `GET` koleksi, `GET` detail, `GET` relasi indikator, atau `PATCH` parsial berhasil. |
| **`201 Created`** | `POST /api/v1/analyses` berhasil membuat record baru; menyertakan header `Location: /api/v1/analyses/{id}`. |
| **`204 No Content`** | `DELETE /api/v1/analyses/{id}` berhasil menghapus record tanpa relasi; respons tanpa body. |
| **`400 Bad Request`** | Body JSON rusak (`readJsonBody`), format parameter path `id` bukan UUID (`parseAnalysisId`), atau parameter kueri tidak valid (mis. `batas=500` atau nama query tak dikenal). |
| **`404 Not Found`** | Record `Analysis` dengan UUID valid tidak ditemukan pada `GET` detail, `GET` indikator, `PATCH` (error Prisma `P2025`), atau `DELETE`. |
| **`405 Method Not Allowed`** | Metode HTTP tidak diimplementasikan pada route (mis. `PUT /api/v1/analyses/{id}`). |
| **`409 Conflict`** | `DELETE /api/v1/analyses/{id}` pada analisis yang masih memiliki relasi `AnalysisIndicator` (`_count.indicators > 0`) atau error kendala FK/unik Prisma (`P2003` pada `DELETE` / `P2002`). |
| **`422 Unprocessable Content`** | JSON valid secara sintaksis, tetapi isi body gagal validasi Zod pada `POST` (mis. `riskScore: 150`, protokol `ftp://`, field wajib kosong) atau `PATCH` (body kosong `{}` atau field tak dikenal). |
| **`500 Internal Server Error`** | Kegagalan dekripsi AEAD atau kesalahan tak terduga server/database. |

---

## 3. Format Galat Problem Details

Seluruh respons error berikut merupakan keluaran nyata (`curl -i`) dari server lokal CyberShield dengan `Content-Type: application/problem+json` sesuai **RFC 9457**.

### a. `400 Bad Request` — Query Invalid (`GET /api/v1/analyses?batas=500`)

```http
HTTP/1.1 400 Bad Request
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Fri, 04 Dec 2026 01:35:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{
  "type": "https://cybershield.local/problems/invalid-parameter",
  "title": "Invalid Parameter",
  "status": 400,
  "detail": "Parameter query untuk daftar analisis tidak valid.",
  "instance": "/api/v1/analyses",
  "errors": [
    {
      "field": "batas",
      "message": "Nilai maksimal 50.",
      "code": "too_big"
    }
  ]
}
```

### b. `404 Not Found` — UUID Tidak Ditemukan (`GET /api/v1/analyses/00000000-0000-4000-8000-000000000000`)

```http
HTTP/1.1 404 Not Found
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Fri, 04 Dec 2026 01:35:22 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{
  "type": "https://cybershield.local/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "Data analisis tidak ditemukan.",
  "instance": "/api/v1/analyses/00000000-0000-4000-8000-000000000000"
}
```

### c. `409 Conflict` — `DELETE` Analisis yang Masih Memiliki Relasi Indikator

```http
HTTP/1.1 409 Conflict
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Fri, 04 Dec 2026 01:35:23 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{
  "type": "https://cybershield.local/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "Data analisis tidak dapat dihapus karena masih memiliki 4 indikator keamanan yang berelasi.",
  "instance": "/api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5"
}
```

### d. `422 Unprocessable Content` — Validasi Isi `POST` Invalid

```http
HTTP/1.1 422 Unprocessable Entity
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Fri, 04 Dec 2026 01:35:22 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{
  "type": "https://cybershield.local/problems/validation-error",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Validasi body permintaan gagal. Periksa kembali field yang dikirim.",
  "instance": "/api/v1/analyses",
  "errors": [
    { "field": "url", "message": "URL harus diawali dengan http:// atau https://", "code": "custom" },
    { "field": "riskScore", "message": "riskScore maksimal 100", "code": "too_big" },
    { "field": "recommendation", "message": "recommendation tidak boleh kosong", "code": "too_small" },
    { "field": "sha256", "message": "sha256 tidak boleh kosong", "code": "too_small" },
    { "field": "hmac", "message": "hmac tidak boleh kosong", "code": "too_small" }
  ]
}
```

---

## 4. Spesifikasi OpenAPI

- **Tautan spesifikasi OpenAPI 3.1.0**: [docs/api/openapi.yaml](../api/openapi.yaml)
- **Konfigurasi Redocly**: [redocly.yaml](../../redocly.yaml)
- **Dokumentasi HTML statis**: [docs/api/index.html](../api/index.html)

### Keluaran `npx @redocly/cli lint docs/api/openapi.yaml` (Tanpa Galat)

```text
validating docs\api\openapi.yaml using lint rules for api 'main'...
docs\api\openapi.yaml: validated in 130ms

Woohoo! Your API description is valid. 🎉
```

Keluaran `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html`:

```text
Found redocly.yaml and using 'openapi' options
Prerendering docs

🎉 bundled successfully in: docs/api/index.html (308 KiB) [⏱ 375ms].
```

### Selisih yang Ditemukan antara Spesifikasi dan Kode, beserta Perbaikannya

1. **Warning `no-server-example.com` pada `servers[0].url`**:
   - *Temuan*: Awalnya `servers[0].url` ditulis `http://localhost:3000/api/v1`, memicu 1 warning dari Redocly (`no-server-example.com`).
   - *Perbaikan*: Diubah menjadi server relatif `/api/v1` sesuai panduan Modul 8 dan ditambahkan [redocly.yaml](../../redocly.yaml) sehingga hasil lint menjadi **0 error, 0 warning**.
2. **Nama Parameter Paginasi (`page`/`limit` vs `halaman`/`batas`)**:
   - *Temuan*: Pada versi awal, skema Zod dan OpenAPI hanya mendefinisikan `page` & `limit`, sehingga `GET /api/v1/analyses?batas=500` tidak ditolak sebagai `400`.
   - *Perbaikan*: Ditambahkan dukungan `halaman` & `batas` beserta `.strict()` pada `lib/api/analyses-schema.ts` dan disinkronkan pada `components.parameters` di `docs/api/openapi.yaml`.
3. **Kontrak `security: []` & Konflik `DELETE` (`409`)**:
   - *Temuan*: Spesifikasi mencantumkan `security: []` dan `DELETE` berelasi `409`, sedangkan draf awal handler masih memblokir akses tanpa sesi (`401`/`403`) dan langsung cascade menghapus relasi (`204`).
   - *Perbaikan*: Handler `/api/v1/analyses/**` diselaraskan dengan `security: []` (tanpa mengubah proteksi RBAC/CSRF di endpoint lama `/api/analysis`), `DELETE` ditambahkan pengecekan `_count.indicators > 0` → `409 Conflict`, serta respons `401`/`403` dihapus dari `docs/api/openapi.yaml` agar 100% cocok dengan implementasi.

---

## 5. Hasil Pengujian Manual

Pengujian dijalankan secara langsung terhadap server lokal (`http://localhost:3000`) dan database PostgreSQL dummy lokal menggunakan `curl -i` pada **4 Desember 2026** dengan:
- ID item berelasi (`4` indikator): `6a1dae0c-be3d-46a9-bd0b-ca706d804ea5`
- ID item baru hasil `POST` tanpa indikator: `cc94ef64-cd43-4da6-8c0d-b8c6a9c71679`
- UUID tidak ditemukan: `00000000-0000-4000-8000-000000000000`

### a. Tabel 15 Kasus Uji Manual (`curl -i`)

| No | Permintaan | Status Harapan | Status Aktual | Lulus/Gagal |
| :-: | :--- | :---: | :---: | :---: |
| 1 | `GET /api/v1/analyses?batas=2` | `200` | `200 OK` (2 item, `meta.limit: 2`, `meta.total: 7`) | **Lulus** |
| 2 | `GET /api/v1/analyses?batas=500` | `400` | `400 Bad Request` (`application/problem+json`) | **Lulus** |
| 3 | `GET /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` | `200` | `200 OK` (detail + 4 indikator) | **Lulus** |
| 4 | `GET /api/v1/analyses/abc` | `400` | `400 Bad Request` (`application/problem+json`) | **Lulus** |
| 5 | `GET /api/v1/analyses/00000000-0000-4000-8000-000000000000` | `404` | `404 Not Found` (`application/problem+json`) | **Lulus** |
| 6 | `POST /api/v1/analyses` (body valid tanpa indikator) | `201` | `201 Created` (+ header `location: /api/v1/analyses/cc94ef64-...`) | **Lulus** |
| 7 | `POST /api/v1/analyses` (JSON rusak) | `400` | `400 Bad Request` (`application/problem+json`, `Invalid JSON`) | **Lulus** |
| 8 | `POST /api/v1/analyses` (isi invalid: `ftp://`, `riskScore: 150`) | `422` | `422 Unprocessable Entity` (`application/problem+json`) | **Lulus** |
| 9 | `PATCH /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (parsial valid) | `200` | `200 OK` (`riskScore: 70`, catatan lama tetap utuh) | **Lulus** |
| 10 | `PATCH /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (`{}`) | `422` | `422 Unprocessable Entity` (`application/problem+json`) | **Lulus** |
| 11 | `DELETE /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (tanpa relasi) | `204` | `204 No Content` (body kosong) | **Lulus** |
| 12 | `DELETE /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (ulang ID) | `404` | `404 Not Found` (`application/problem+json`) | **Lulus** |
| 13 | `DELETE /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` (dengan relasi) | `409` | `409 Conflict` (`application/problem+json`, 4 indikator) | **Lulus** |
| 14 | `GET /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5/indicators` | `200` | `200 OK` (4 indikator, `meta.total: 4`) | **Lulus** |
| 15 | `PUT /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` | `405` | `405 Method Not Allowed` | **Lulus** |

### b. Persentase Kasus Lulus

- **Total kasus uji**: 15 kasus (target minimal 12 kasus)
- **Jumlah lulus**: 15 kasus
- **Persentase lulus**: **`15 / 15 = 100%`** *(memenuhi target minimal 90%)*

### c. Cuplikan Keluaran Aktual `curl -i`

```http
# Kasus 6: POST /api/v1/analyses (201 Created + header Location)
HTTP/1.1 201 Created
content-type: application/json
location: /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679
Date: Fri, 04 Dec 2026 01:35:22 GMT

{"data":{"id":"cc94ef64-cd43-4da6-8c0d-b8c6a9c71679","url":"http://promo-hadiah-kilat.xyz/verifikasi.php","riskScore":85,"isSafe":false,"recommendation":"Hindari membuka tautan ini karena terindikasi phishing.","sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","hmac":"a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90","encryptedNotes":"Item uji POST Modul 8 tanpa relasi indikator.","userId":null,"createdAt":"2026-12-04T01:35:22.592Z","indicators":[]}}

# Kasus 10: PATCH /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679 dengan {} (422)
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json
Date: Fri, 04 Dec 2026 01:35:22 GMT

{"type":"https://cybershield.local/problems/validation-error","title":"Unprocessable Content","status":422,"detail":"Validasi pembaruan analisis gagal. Kirim minimal satu field valid tanpa field tak dikenal.","instance":"/api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679","errors":[{"field":"_root","message":"Setidaknya ada satu field yang harus diperbarui.","code":"custom"}]}

# Kasus 11: DELETE tanpa relasi (204 No Content tanpa body)
HTTP/1.1 204 No Content
Date: Fri, 04 Dec 2026 01:35:22 GMT

# Kasus 12: DELETE ulang ID yang sama (404 Not Found)
HTTP/1.1 404 Not Found
content-type: application/problem+json
Date: Fri, 04 Dec 2026 01:35:23 GMT

{"type":"https://cybershield.local/problems/not-found","title":"Not Found","status":404,"detail":"Data analisis tidak ditemukan.","instance":"/api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679"}

# Kasus 15 & Cek OPTIONS: PUT ditolak (405) & header Allow tanpa PUT
HTTP/1.1 405 Method Not Allowed
Date: Fri, 04 Dec 2026 01:35:24 GMT

HTTP/1.1 204 No Content
allow: DELETE, GET, HEAD, OPTIONS, PATCH
Date: Fri, 04 Dec 2026 01:35:24 GMT
```

*(Daftar lengkap perintah `curl` dan 6 skenario Bruno/Thunder Client tersedia di [docs/api/pengujian-manual.md](../api/pengujian-manual.md). Tangkapan layar koleksi Bruno/Thunder Client dapat ditambahkan di bagian ini bila diperlukan.)*

---

## 6. Keputusan Teknis dan Kendala

1. **Alasan Memilih `400 Bad Request` vs `422 Unprocessable Content`**:
   - **`400 Bad Request`** digunakan ketika struktur/sintaksis permintaan rusak sebelum menyentuh aturan domain payload: JSON tidak dapat diparse (`request.json()` gagal), format parameter path `{id}` bukan UUID valid, atau parameter kueri (`batas=500`, parameter tak dikenal) melanggar kontrak URL.
   - **`422 Unprocessable Content`** digunakan ketika body JSON sudah valid secara sintaksis, tetapi nilainya melanggar aturan validasi domain Zod (mis. `riskScore` di luar `0..100`, URL tidak memakai `http://`/`https://`, field wajib kosong, atau body `PATCH {}` tanpa satu pun field yang diubah).
2. **Alasan Memilih `409 Conflict` pada `DELETE`**:
   - Pada `prisma/schema.prisma`, relasi `AnalysisIndicator` memiliki `onDelete: Cascade` dan skema database tidak diubah pada Modul 8. Untuk mencegah penghapusan analisis yang masih memiliki indikator terkait sekaligus memenuhi perilaku *referential guard* (`count relasi + delete`), handler memeriksa `_count.indicators > 0` terlebih dahulu (serta menangkap `P2003`) dan mengembalikan `409 Conflict` (`application/problem+json`). Analisis tanpa indikator dihapus dan mengembalikan `204 No Content`.
3. **Alasan Memilih Batas Maksimum Paginasi (`50`)**:
   - Batas maksimum `50` item per permintaan mencegah *unbounded query* yang membebani PostgreSQL dan memori server, terutama karena setiap record `Analysis` menyertakan relasi `indicators` dan proses dekripsi AEAD AES-256-GCM pada `encryptedNotes` di sisi server.
4. **Kendala yang Dihadapi & Solusi**:
   - *Tipe ID Aktual adalah UUID*: Model `Analysis` memakai `@db.Uuid` (bukan `Int`), sehingga validasi ID menggunakan `uuidSchema` dari `lib/validation.ts`.
   - *Pemeliharaan `encryptedNotes` pada `PATCH`*: Saat `PATCH` parsial tidak mengirim `encryptedNotes`, handler mendekripsi nilai aktual dari database sehingga catatan terenkripsi lama tidak tertimpa atau tampil `null`.
   - *Isolasi Fitur Lama*: Seluruh endpoint Modul 8 ditempatkan di `/api/v1/analyses/**` agar endpoint lama `/api/analysis`, Server Actions, dan halaman UI tetap bekerja normal.

---

## 7. Catatan Pemanfaatan AI

- **Alat yang Digunakan**: Antigravity Coding Assistant.
- **Perintah Utama yang Diberikan**:
  1. Inspeksi read-only workspace (Prompt 0) untuk mengidentifikasi model `Analysis`, relasi `AnalysisIndicator`, tipe ID UUID, dan skema Zod eksisting.
  2. Pembuatan helper Problem Details RFC 9457 (`lib/api/problem.ts`) dan skema Zod API v1 (`lib/api/analyses-schema.ts`).
  3. Implementasi route handler koleksi (`GET`, `POST`) dan detail/relasi (`GET`, `PATCH`, `DELETE`, `GET /indicators`).
  4. Penyusunan dan sinkronisasi spesifikasi OpenAPI 3.1.0 (`docs/api/openapi.yaml`), `redocly.yaml`, serta validasi dengan Redocly CLI.
  5. Audit kepatuhan terhadap Panduan Modul 8, eksekusi 15 pengujian `curl -i` pada database dummy lokal, dan penyusunan dokumen teknis `docs/praktikum/modul-08.md`.
- **Bagian yang Digunakan**: Struktur awal dan implementasi `lib/api/problem.ts`, `lib/api/analyses-schema.ts`, `app/api/v1/analyses/**`, `docs/api/openapi.yaml`, `redocly.yaml`, `docs/api/pengujian-manual.md`, serta kerangka dokumen teknis ini.
- **Cara Memverifikasi**:
  1. Pemeriksaan tipe TypeScript: `npx tsc --noEmit` (**0 error**).
  2. Pemeriksaan linter kode: `npm run lint` (**0 error, 0 warning**).
  3. Validasi OpenAPI & build dokumentasi: `npx @redocly/cli lint docs/api/openapi.yaml` (**0 error, 0 warning**) dan `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html`.
  4. Pengujian langsung 15 skenario `curl -i` dan `OPTIONS` terhadap server lokal (`http://localhost:3000`) dan database PostgreSQL dummy lokal dengan hasil **15/15 lulus (100%)**.
