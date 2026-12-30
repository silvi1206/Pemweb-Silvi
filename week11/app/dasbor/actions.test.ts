import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));
vi.mock("@/lib/layanan/analyses", () => ({
  buatAnalysisMilik: vi.fn(),
  hapusAnalysisMilik: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

import { ambilSesi } from "@/lib/dal";
import { buatAnalysisMilik, hapusAnalysisMilik } from "@/lib/layanan/analyses";
import { buatAnalysis, hapusAnalysis } from "./actions";

function buatFormData(isi: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(isi)) {
    fd.set(k, v);
  }
  return fd;
}

const STATE_AWAL = {};
const DATA_FORM_SAH = {
  url: "https://portal.uji.local/cek",
  encryptedNotes: "Catatan singkat uji unit",
};
const VALID_UUID = "11111111-1111-4111-8111-111111111001";

describe("Server Action buatAnalysis (app/dasbor/actions.ts)", () => {
  it("tanpa sesi: ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await buatAnalysis(STATE_AWAL, buatFormData(DATA_FORM_SAH));

    expect(hasil.sukses).toBe(false);
    expect(buatAnalysisMilik).not.toHaveBeenCalled();
  });

  it("pemilik diambil dari sesi, bukan dari formulir (anti mass assignment pemilikId)", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      email: "pengguna1@uji.local",
      name: "Pengguna 1",
    });

    const hasil = await buatAnalysis(
      STATE_AWAL,
      buatFormData({ ...DATA_FORM_SAH, pemilikId: "u-2" })
    );

    expect(hasil.sukses).toBe(true);
    expect(buatAnalysisMilik).toHaveBeenCalledTimes(1);
    expect(buatAnalysisMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1", peran: "PENGGUNA" }),
      expect.objectContaining({ url: DATA_FORM_SAH.url })
    );
  });

  it("URL dengan protokol tidak valid ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
    });

    const hasil = await buatAnalysis(
      STATE_AWAL,
      buatFormData({ url: "ftp://tidak-sah.uji.local/file" })
    );

    expect(hasil.sukses).toBe(false);
    expect(buatAnalysisMilik).not.toHaveBeenCalled();
  });
});

describe("Server Action hapusAnalysis (app/dasbor/actions.ts)", () => {
  it("tanpa sesi: ditolak dan hapusAnalysisMilik tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await hapusAnalysis(
      STATE_AWAL,
      buatFormData({ id: VALID_UUID })
    );

    expect(hasil.sukses).toBe(false);
    expect(hapusAnalysisMilik).not.toHaveBeenCalled();
  });

  it("ID bukan UUID ditolak tanpa memanggil DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });

    const hasil = await hapusAnalysis(
      STATE_AWAL,
      buatFormData({ id: "bukan-uuid" })
    );

    expect(hasil.sukses).toBe(false);
    expect(hapusAnalysisMilik).not.toHaveBeenCalled();
  });

  it("gagal saat hapusAnalysisMilik mengembalikan false (bukan milik pengguna)", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(hapusAnalysisMilik).mockResolvedValue(false);

    const hasil = await hapusAnalysis(
      STATE_AWAL,
      buatFormData({ id: VALID_UUID })
    );

    expect(hasil.sukses).toBe(false);
    expect(hapusAnalysisMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1" }),
      VALID_UUID
    );
  });

  it("berhasil saat hapusAnalysisMilik mengembalikan true", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(hapusAnalysisMilik).mockResolvedValue(true);

    const hasil = await hapusAnalysis(
      STATE_AWAL,
      buatFormData({ id: VALID_UUID })
    );

    expect(hasil.sukses).toBe(true);
    expect(hapusAnalysisMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1" }),
      VALID_UUID
    );
  });
});
