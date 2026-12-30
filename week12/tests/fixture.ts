import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import type { Peran } from "@/lib/otorisasi";

// UUID deterministik (setara ID 9001 & 9002 di modul untuk kolom @db.Uuid PostgreSQL)
export const ID_ANALYSIS_P1 = "11111111-1111-4111-8111-111111119001";
export const ID_ANALYSIS_P2 = "22222222-2222-4222-8222-222222229002";

function pastikanDatabaseUji() {
  const rawUrl = process.env.DATABASE_URL ?? "";
  let dbName = "";
  try {
    dbName = new URL(rawUrl).pathname.replace(/^\/+/, "");
  } catch {
    dbName = "";
  }
  if (!dbName.includes("_uji")) {
    throw new Error(
      "Penjaga aktif: bersihkanDb/fixture hanya boleh berjalan pada basis data *_uji."
    );
  }
}

export async function bersihkanDb() {
  pastikanDatabaseUji();
  await prisma.analysisIndicator.deleteMany();
  await prisma.analysis.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.verification.deleteMany();
  await prisma.user.deleteMany();
}

export async function buatAkunUji(
  nama: string,
  peran: Peran = "PENGGUNA"
): Promise<{ id: string; email: string; name: string; peran: Peran }> {
  pastikanDatabaseUji();
  const email = `${nama}@uji.local`;
  const password = process.env.SANDI_UJI ?? "SandiUji-CyberShield-2026!";

  const hasil = await auth.api.signUpEmail({
    body: {
      name: nama,
      email,
      password,
    },
  });

  if (!hasil?.user?.id) {
    throw new Error(`Gagal membuat akun uji sintetis untuk ${email}.`);
  }

  if (peran === "ADMIN") {
    await prisma.user.update({
      where: { id: hasil.user.id },
      data: { role: "ADMIN" },
    });
  }

  return {
    id: hasil.user.id,
    email,
    name: nama,
    peran,
  };
}

export async function buatAnalysisUji(
  pemilikId: string,
  url: string,
  opsi?: {
    id?: string;
    riskScore?: number;
    isSafe?: boolean;
    recommendation?: string;
  }
) {
  pastikanDatabaseUji();
  const riskScore = opsi?.riskScore ?? 10;
  const isSafe = opsi?.isSafe ?? true;
  const recommendation =
    opsi?.recommendation ?? "Data sintetis analisis untuk pengujian otomatis.";
  const sha256 = crypto.createHash("sha256").update(url).digest("hex");
  const hmac = crypto
    .createHmac("sha256", "uji-hmac-key")
    .update(`${url}|${riskScore}|${isSafe}`)
    .digest("hex");

  return prisma.analysis.create({
    data: {
      ...(opsi?.id ? { id: opsi.id } : {}),
      url,
      riskScore,
      isSafe,
      recommendation,
      sha256,
      hmac,
      pemilikId,
      userId: pemilikId,
    },
  });
}

export const buatItemUji = buatAnalysisUji;
