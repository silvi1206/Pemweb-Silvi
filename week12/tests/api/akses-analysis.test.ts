import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));

import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { DELETE as deleteAnalysis } from "@/app/api/v1/analyses/[id]/route";
import { GET as getPengguna } from "@/app/api/v1/pengguna/route";
import { A, ADMIN, B, buatDataUji } from "../data-uji";

const mockedAmbilSesi = vi.mocked(ambilSesi);

describe("Matriks Akses Route Handler Modul 10 (/api/v1/analyses/[id] & /api/v1/pengguna)", () => {
  let analysisAId = "";

  beforeEach(async () => {
    vi.clearAllMocks();
    const data = await buatDataUji();
    analysisAId = data.analysisAId;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each([
    { nama: "tanpa sesi (tamu)", sesi: null, statusHarapan: 401 },
    { nama: "pengguna lain B (IDOR)", sesi: B, statusHarapan: 404 },
    { nama: "pemilik A", sesi: A, statusHarapan: 204 },
    { nama: "ADMIN", sesi: ADMIN, statusHarapan: 204 },
  ])(
    "DELETE /api/v1/analyses/[id] — $nama -> $statusHarapan",
    async ({ sesi, statusHarapan }) => {
      mockedAmbilSesi.mockResolvedValue(sesi);

      const req = new Request(
        `http://localhost:3000/api/v1/analyses/${analysisAId}`,
        { method: "DELETE" }
      );
      const res = await deleteAnalysis(req, {
        params: Promise.resolve({ id: analysisAId }),
      });

      expect(res.status).toBe(statusHarapan);
      if (statusHarapan >= 400) {
        expect(res.headers.get("content-type")).toContain(
          "application/problem+json"
        );
      }
    }
  );

  it.each([
    { nama: "tanpa sesi (tamu)", sesi: null, statusHarapan: 401 },
    { nama: "PENGGUNA A (bukan ADMIN)", sesi: A, statusHarapan: 403 },
    { nama: "ADMIN", sesi: ADMIN, statusHarapan: 200 },
  ])(
    "GET /api/v1/pengguna — $nama -> $statusHarapan",
    async ({ sesi, statusHarapan }) => {
      mockedAmbilSesi.mockResolvedValue(sesi);

      const res = await getPengguna();
      expect(res.status).toBe(statusHarapan);

      if (statusHarapan === 200) {
        const body = await res.json();
        expect(Array.isArray(body.data)).toBe(true);
        expect(body.data.length).toBeGreaterThanOrEqual(3);
        // Pastikan DTO minimal tidak membocorkan passwordHash
        expect(body.data[0]).not.toHaveProperty("passwordHash");
      } else {
        expect(res.headers.get("content-type")).toContain(
          "application/problem+json"
        );
      }
    }
  );
});
