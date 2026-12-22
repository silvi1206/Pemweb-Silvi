# Catatan Bukti Praktikum Modul 9 — CyberShield

*(Catatan sementara untuk penyusunan Dokumen Teknis. Tidak berisi rahasia/kredensial.)*

---

## Bagian 1 — Konsumsi Layanan Eksternal (`GET /api/v1/cuaca`)

### 1. Respons `200 OK` (Alamat asli `https://api.open-meteo.com/v1/forecast`)

Perintah: `curl -i http://localhost:3000/api/v1/cuaca`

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

### 2. Respons `503 Service Unavailable` (Alamat uji gagal `https://api.open-meteo.invalid/v1/forecast`)

Perintah: `curl -i http://localhost:3000/api/v1/cuaca`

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

### 3. Validasi OpenAPI (`npx @redocly/cli lint docs/api/openapi.yaml`)

```text
validating docs\api\openapi.yaml using lint rules for api 'main'...
[1] docs\api\openapi.yaml:226:7 at #/paths/~1cuaca/get/responses

Operation must have at least one `4XX` response.

docs\api\openapi.yaml: validated in 138ms

Woohoo! Your API description is valid. 🎉
You have 1 warning.
```

---

## Bagian 4 & 5 — Pengujian API & Layanan Eksternal dengan Vitest

### 1. Isolasi Basis Data Uji (`produk_test` vs `cybershield`)

- Jumlah baris tabel `Analysis` di basis data pengembangan (`cybershield`) **sebelum uji**: `7`
- Jumlah baris tabel `Analysis` di basis data pengembangan (`cybershield`) **sesudah uji**: `7` *(tidak berubah)*
- Jumlah baris tabel `Analysis` di basis data uji (`produk_test`) sesudah uji: `1` *(data sintetis uji)*

### 2. Hasil `npm run test:run` (24/24 Lulus)

```text
> silpi-produk@0.1.0 test:run
> vitest run

 RUN  v3.2.7 D:/Project CyberShield/cybershield

 ✓ tests/api/analyses-id.test.ts (9 tests) 475ms
 ✓ tests/api/analyses.test.ts (9 tests) 455ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 19ms
 ✓ tests/api/cuaca.test.ts (2 tests) 13ms

 Test Files  4 passed (4)
      Tests  24 passed (24)
```

### 3. Uji Mutasi (`status: 422` → `status: 400` pada validasi `POST /api/v1/analyses`)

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

*(Kode kemudian dikembalikan ke `status: 422` dan seluruh 24/24 uji kembali lulus.)*
