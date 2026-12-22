import { prisma } from "@/lib/prisma";
import type { Pengguna } from "@/lib/otorisasi";

export const A: Pengguna = {
  id: "11111111-1111-4111-8111-111111111111",
  peran: "PENGGUNA",
  email: "a@contoh.test",
  name: "Pengguna A",
};

export const B: Pengguna = {
  id: "22222222-2222-4222-8222-222222222222",
  peran: "PENGGUNA",
  email: "b@contoh.test",
  name: "Pengguna B",
};

export const ADMIN: Pengguna = {
  id: "33333333-3333-4333-8333-333333333333",
  peran: "ADMIN",
  email: "admin@contoh.test",
  name: "Admin Uji",
};

function assertTestDatabase() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl.includes("produk_test")) {
    throw new Error(
      `Pengaman aktif: DATABASE_URL wajib mengarah ke produk_test, bukan "${dbUrl}".`
    );
  }
}

/**
 * Membersihkan data uji `@contoh.test` lama pada basis data uji `produk_test`
 * dan membuat ulang 3 akun sintetis (A, B, ADMIN) beserta 1 Analysis milik A.
 */
export async function buatDataUji(): Promise<{ analysisAId: string }> {
  assertTestDatabase();

  const emails = [A.email!, B.email!, ADMIN.email!];
  const ids = [A.id, B.id, ADMIN.id];

  // Hapus data uji lama dengan urutan relasi yang aman
  await prisma.analysisIndicator.deleteMany({
    where: {
      analysis: {
        OR: [{ pemilikId: { in: ids } }, { userId: { in: ids } }],
      },
    },
  });
  await prisma.analysis.deleteMany({
    where: {
      OR: [{ pemilikId: { in: ids } }, { userId: { in: ids } }],
    },
  });
  await prisma.session.deleteMany({
    where: { userId: { in: ids } },
  });
  await prisma.account.deleteMany({
    where: { userId: { in: ids } },
  });
  await prisma.user.deleteMany({
    where: {
      OR: [{ id: { in: ids } }, { email: { in: emails } }],
    },
  });

  await prisma.user.createMany({
    data: [
      {
        id: A.id,
        email: A.email!,
        name: A.name!,
        role: "PENGGUNA",
        emailVerified: true,
      },
      {
        id: B.id,
        email: B.email!,
        name: B.name!,
        role: "PENGGUNA",
        emailVerified: true,
      },
      {
        id: ADMIN.id,
        email: ADMIN.email!,
        name: ADMIN.name!,
        role: "ADMIN",
        emailVerified: true,
      },
    ],
  });

  const analysisA = await prisma.analysis.create({
    data: {
      url: "https://contoh-milik-a.example.org/login",
      riskScore: 65,
      isSafe: false,
      recommendation: "Tautan uji sintetis milik Pengguna A.",
      sha256: "a".repeat(64),
      hmac: "b".repeat(64),
      pemilikId: A.id,
      userId: A.id,
    },
  });

  return { analysisAId: analysisA.id };
}
