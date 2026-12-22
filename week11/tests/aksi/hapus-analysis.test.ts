import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));

import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { hapusAnalysis } from "@/app/dasbor/actions";
import { A, B, buatDataUji } from "../data-uji";

const mockedAmbilSesi = vi.mocked(ambilSesi);

describe("Uji Akses Tidak Sah & IDOR pada Server Action hapusAnalysis (Modul 10)", () => {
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
    {
      nama: "tanpa sesi (tamu)",
      sesi: null,
      harapanSukses: false,
      sisaBaris: 1,
    },
    {
      nama: "pengguna lain B (IDOR)",
      sesi: B,
      harapanSukses: false,
      sisaBaris: 1,
    },
    {
      nama: "pemilik A",
      sesi: A,
      harapanSukses: true,
      sisaBaris: 0,
    },
  ])(
    "hapusAnalysis langsung — $nama (sisa baris di DB: $sisaBaris)",
    async ({ sesi, harapanSukses, sisaBaris }) => {
      mockedAmbilSesi.mockResolvedValue(sesi);

      const fd = new FormData();
      fd.set("id", analysisAId);

      const hasil = await hapusAnalysis({}, fd);
      expect(hasil.sukses).toBe(harapanSukses);

      if (sesi === B) {
        expect(hasil.pesan).toBe("Analisis tidak ditemukan.");
      }

      const jumlahSisa = await prisma.analysis.count({
        where: { id: analysisAId },
      });
      expect(jumlahSisa).toBe(sisaBaris);
    }
  );
});
