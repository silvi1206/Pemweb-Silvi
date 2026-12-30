import { describe, expect, it } from "vitest";
import { createAnalysisSchema, updateAnalysisSchema } from "./validation";
import { listAnalysesQuerySchema } from "./api/analyses-schema";

const DATA_SAH = {
  url: "https://portal.uji.local/beranda",
  riskScore: 15,
  isSafe: true,
  recommendation: "Tautan portal aman dengan HTTPS valid.",
  sha256: "a".repeat(64),
  hmac: "b".repeat(64),
  encryptedNotes: "Catatan sintetis untuk uji skema.",
};

describe("Skema Zod entitas Analysis (createAnalysisSchema & updateAnalysisSchema)", () => {
  it.each([
    ["data lengkap sah", DATA_SAH],
    [
      "recommendation tepat 3 karakter (nilai batas bawah)",
      { ...DATA_SAH, recommendation: "abc" },
    ],
    ["riskScore tepat 0 (nilai batas bawah)", { ...DATA_SAH, riskScore: 0 }],
    ["riskScore tepat 100 (nilai batas atas)", { ...DATA_SAH, riskScore: 100 }],
  ])("menerima %s", (_, data) => {
    expect(createAnalysisSchema.safeParse(data).success).toBe(true);
  });

  it.each([
    [
      "recommendation 2 karakter (di bawah batas)",
      { ...DATA_SAH, recommendation: "ab" },
      "recommendation",
    ],
    [
      "recommendation hanya spasi (tertolak setelah .trim())",
      { ...DATA_SAH, recommendation: "   " },
      "recommendation",
    ],
    [
      "protokol URL selain http/https",
      { ...DATA_SAH, url: "ftp://berkas.uji.local/file.zip" },
      "url",
    ],
    [
      "riskScore di atas batas (> 100)",
      { ...DATA_SAH, riskScore: 101 },
      "riskScore",
    ],
  ])("menolak %s pada field yang tepat", (_, data, field) => {
    const hasil = createAnalysisSchema.safeParse(data);
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.path).toEqual([field]);
  });

  it("menolak field tambahan pemilikId pada createAnalysisSchema (anti mass assignment)", () => {
    const hasil = createAnalysisSchema.safeParse({
      ...DATA_SAH,
      pemilikId: "u-lain",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak field tambahan pemilikId dan objek kosong {} pada updateAnalysisSchema", () => {
    expect(
      updateAnalysisSchema.safeParse({
        recommendation: "Ubah rekomendasi sah",
        pemilikId: "u-lain",
      }).success
    ).toBe(false);
    expect(updateAnalysisSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    ["sortBy di luar pilihan enum", { sortBy: "kategoriAsing" }, "sortBy"],
    ["isSafe di luar true/false", { isSafe: "mungkin" }, "isSafe"],
    ["batas melebihi 50", { batas: "51" }, "batas"],
  ])("listAnalysesQuerySchema menolak %s", (_, query, field) => {
    const hasil = listAnalysesQuerySchema.safeParse(query);
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.path).toEqual([field]);
  });
});
