import { beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("@/lib/prisma", () => ({
  prisma: {
    analysis: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { PATCH } from "@/app/api/v1/analyses/[id]/route";

const mockedAmbilSesi = vi.mocked(ambilSesi);
const mockedUpdateMany = vi.mocked(prisma.analysis.updateMany);
const mockedFindUnique = vi.mocked(prisma.analysis.findUnique);

const ITEM_ANI_ID = "bbbf362c-4911-4d34-a675-026cb5675795";

function buatPermintaanPatch(body: Record<string, unknown>) {
  return new Request(`http://localhost:3000/api/v1/analyses/${ITEM_ANI_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Uji Regresi IDOR — PATCH /api/v1/analyses/[id] (Modul 11 A01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengembalikan 401 ketika permintaan dilakukan tanpa sesi", async () => {
    mockedAmbilSesi.mockResolvedValue(null);

    const res = await PATCH(
      buatPermintaanPatch({ recommendation: "Coba ubah tanpa sesi" }),
      { params: Promise.resolve({ id: ITEM_ANI_ID }) }
    );

    expect(res.status).toBe(401);
    expect(mockedUpdateMany).not.toHaveBeenCalled();
  });

  it("mengembalikan 404 ketika PENGGUNA Budi mengubah item milik Ani dan memfilter pemilikId: 'u-budi'", async () => {
    mockedAmbilSesi.mockResolvedValue({
      id: "u-budi",
      peran: "PENGGUNA",
      email: "budi@contoh.test",
      name: "Budi",
    });
    mockedUpdateMany.mockResolvedValue({ count: 0 });

    const res = await PATCH(
      buatPermintaanPatch({ recommendation: "Diubah paksa oleh Budi" }),
      { params: Promise.resolve({ id: ITEM_ANI_ID }) }
    );

    expect(res.status).toBe(404);
    expect(mockedUpdateMany).toHaveBeenCalledTimes(1);
    expect(mockedUpdateMany).toHaveBeenCalledWith({
      where: {
        id: ITEM_ANI_ID,
        pemilikId: "u-budi",
      },
      data: {
        recommendation: "Diubah paksa oleh Budi",
      },
    });
  });

  it("mengembalikan 200 ketika ADMIN mengubah item milik Ani tanpa pembatasan pemilikId", async () => {
    mockedAmbilSesi.mockResolvedValue({
      id: "u-admin",
      peran: "ADMIN",
      email: "admin@contoh.test",
      name: "Admin",
    });
    mockedUpdateMany.mockResolvedValue({ count: 1 });
    mockedFindUnique.mockResolvedValue({
      id: ITEM_ANI_ID,
      url: "https://portal-kampus.contoh.test/panduan-keamanan",
      riskScore: 10,
      isSafe: true,
      recommendation: "Diperbarui oleh Admin untuk moderasi",
      sha256: "1111",
      hmac: "2222",
      createdAt: new Date("2026-12-15T00:00:00.000Z"),
      encryptedNotes: null,
      userId: null,
      pemilikId: "u-ani",
      indicators: [],
    } as never);

    const res = await PATCH(
      buatPermintaanPatch({ recommendation: "Diperbarui oleh Admin untuk moderasi" }),
      { params: Promise.resolve({ id: ITEM_ANI_ID }) }
    );

    expect(res.status).toBe(200);
    expect(mockedUpdateMany).toHaveBeenCalledTimes(1);
    const arg = mockedUpdateMany.mock.calls[0]?.[0];
    expect(arg?.where).toEqual({ id: ITEM_ANI_ID });
    expect(arg?.where).not.toHaveProperty("pemilikId");
  });

  it("mengembalikan 422 ketika body mengandung field tak dikenal (strictObject)", async () => {
    mockedAmbilSesi.mockResolvedValue({
      id: "u-ani",
      peran: "PENGGUNA",
      email: "ani@contoh.test",
      name: "Ani",
    });

    const res = await PATCH(
      buatPermintaanPatch({
        recommendation: "Ubah sah",
        pemilikId: "u-budi",
      }),
      { params: Promise.resolve({ id: ITEM_ANI_ID }) }
    );

    expect(res.status).toBe(422);
    expect(mockedUpdateMany).not.toHaveBeenCalled();
  });
});
