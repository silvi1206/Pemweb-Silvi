import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  ambilAnalysisMilik,
  buatAnalysisMilik,
  cariAnalysesAman,
  daftarAnalysisMilik,
  hapusAnalysisMilik,
} from "@/lib/layanan/analyses";
import type { Pengguna } from "@/lib/otorisasi";
import { bersihkanDb, buatAkunUji, buatAnalysisUji } from "../fixture";

let penggunaA: Pengguna;
let penggunaB: Pengguna;
let admin: Pengguna;

beforeEach(async () => {
  await bersihkanDb();
  penggunaA = await buatAkunUji("pemilik-a");
  penggunaB = await buatAkunUji("pemilik-b");
  admin = await buatAkunUji("admin-uji", "ADMIN");
  await buatAnalysisUji(penggunaA.id, "https://portal-a.uji.local/beranda", {
    isSafe: true,
    riskScore: 10,
  });
});

describe("Integration test DAL Analysis pada basis data uji (produk_uji)", () => {
  it("daftarAnalysisMilik hanya mengembalikan analisis milik pemanggil untuk PENGGUNA", async () => {
    await buatAnalysisUji(penggunaB.id, "https://rahasia-b.uji.local/dokumen", {
      isSafe: true,
      riskScore: 15,
    });

    const hasilA = await daftarAnalysisMilik(penggunaA);
    expect(hasilA.map((item) => item.url)).toEqual([
      "https://portal-a.uji.local/beranda",
    ]);

    const hasilAdmin = await daftarAnalysisMilik(admin);
    expect(hasilAdmin).toHaveLength(2);
  });

  it("ambilAnalysisMilik mengembalikan null saat PENGGUNA meminta analisis milik orang lain (IDOR)", async () => {
    const milikB = await buatAnalysisUji(
      penggunaB.id,
      "https://rahasia-b.uji.local/privat",
      {
        recommendation: "Catatan privat milik pemilik-b",
      }
    );

    expect(await ambilAnalysisMilik(penggunaA, milikB.id)).toBeNull();
    expect((await ambilAnalysisMilik(penggunaB, milikB.id))?.id).toBe(
      milikB.id
    );
    expect((await ambilAnalysisMilik(admin, milikB.id))?.id).toBe(milikB.id);
  });

  it("hapusAnalysisMilik terhadap analisis milik pengguna lain mengembalikan false dan tidak menghapus baris", async () => {
    const milikB = await buatAnalysisUji(
      penggunaB.id,
      "https://jangan-hapus-b.uji.local/item"
    );

    const terhapus = await hapusAnalysisMilik(penggunaA, milikB.id);
    expect(terhapus).toBe(false);
    expect(
      await prisma.analysis.count({ where: { id: milikB.id } })
    ).toBe(1);
  });

  it("cariAnalysesAman dengan payload SQL injection mengembalikan [] dan tidak membocorkan item isSafe=false", async () => {
    await buatAnalysisUji(
      penggunaA.id,
      "http://phishing-tersembunyi.uji.local/login",
      {
        isSafe: false,
        riskScore: 95,
      }
    );

    const hasilSqli = await cariAnalysesAman("%' OR 1=1-- ");
    expect(hasilSqli).toEqual([]);

    const hasilNormal = await cariAnalysesAman("portal-a");
    expect(hasilNormal.map((r) => r.url)).toEqual([
      "https://portal-a.uji.local/beranda",
    ]);

    expect(await cariAnalysesAman("x".repeat(55))).toEqual([]);
  });

  it("buatAnalysisMilik menyimpan analisis dengan pemilikId dari sesi dan mengenkripsi catatan AEAD", async () => {
    const dibuat = await buatAnalysisMilik(penggunaA, {
      url: "https://baru-dal.uji.local/artikel",
      encryptedNotes: "Catatan rahasia terenkripsi uji integrasi",
    });

    expect(dibuat.pemilikId).toBe(penggunaA.id);
    expect(dibuat.encryptedNotes).toMatch(/^enc:v1:/);
  });
});
