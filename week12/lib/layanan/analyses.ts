import "server-only";
import crypto from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { analyzeUrl } from "@/lib/url-analyzer";
import { encryptNote } from "@/lib/crypto/aead";
import { cakupanAnalysis, type Pengguna } from "@/lib/otorisasi";

export interface IndicatorPublik {
  id: string;
  type: string;
  status: string;
  isAlert: boolean;
  detail: string;
}

export interface AnalysisPublik {
  id: string;
  url: string;
  riskScore: number;
  isSafe: boolean;
  recommendation: string;
  sha256: string;
  hmac: string;
  createdAt: string;
  indicators: IndicatorPublik[];
}

export interface DaftarAnalysesPublikResult {
  items: AnalysisPublik[];
  diambilPada: string;
}

export interface AnalysisDasborItem {
  id: string;
  url: string;
  riskScore: number;
  isSafe: boolean;
  recommendation: string;
  pemilikId: string | null;
  pemilikEmail: string | null;
  createdAt: string;
}

/**
 * Mengambil seluruh data publik Analysis (urut berdasarkan id) dengan Cache Components.
 * Di-cache memakai profil "hours" dan tag "analyses" yang dapat diinvalidasi lewat revalidateTag.
 */
export async function daftarAnalysesPublik(): Promise<DaftarAnalysesPublikResult> {
  "use cache";
  cacheLife("hours");
  cacheTag("analyses");

  const records = await prisma.analysis.findMany({
    orderBy: { id: "asc" },
    include: {
      indicators: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const items: AnalysisPublik[] = records.map((rec) => ({
    id: rec.id,
    url: rec.url,
    riskScore: rec.riskScore,
    isSafe: rec.isSafe,
    recommendation: rec.recommendation,
    sha256: rec.sha256,
    hmac: rec.hmac,
    createdAt: rec.createdAt.toISOString(),
    indicators: rec.indicators.map((ind) => ({
      id: ind.id,
      type: ind.type,
      status: ind.status,
      isAlert: ind.isAlert,
      detail: ind.detail,
    })),
  }));

  return {
    items,
    diambilPada: new Date().toISOString(),
  };
}

/**
 * Mengambil daftar Analysis sesuai cakupan kepemilikan pengguna aktif (Modul 10).
 * - PENGGUNA: hanya Analysis dengan `pemilikId = p.id`
 * - ADMIN: seluruh Analysis (`cakupanAnalysis(p)` -> `{}`)
 */
export async function daftarAnalysisMilik(
  p: Pengguna
): Promise<AnalysisDasborItem[]> {
  const records = await prisma.analysis.findMany({
    where: cakupanAnalysis(p),
    orderBy: { createdAt: "desc" },
    include: {
      pemilik: {
        select: {
          email: true,
        },
      },
    },
  });

  return records.map((rec) => ({
    id: rec.id,
    url: rec.url,
    riskScore: rec.riskScore,
    isSafe: rec.isSafe,
    recommendation: rec.recommendation,
    pemilikId: rec.pemilikId,
    pemilikEmail: rec.pemilik?.email ?? null,
    createdAt: rec.createdAt.toISOString(),
  }));
}

/**
 * Membuat record Analysis baru yang pemilikId-nya selalu diisi dari sesi server (`p.id`),
 * bukan dari input klien.
 */
export async function buatAnalysisMilik(
  p: Pengguna,
  data: {
    url: string;
    encryptedNotes?: string | null;
  }
) {
  const result = analyzeUrl(data.url);
  const analysisId = crypto.randomUUID();
  const sha256 = crypto.createHash("sha256").update(data.url).digest("hex");
  const hmacKey =
    process.env.HMAC_SECRET_KEY ||
    process.env.SESSION_SECRET ||
    "cybershield-hmac-internal";
  const hmac = crypto
    .createHmac("sha256", hmacKey)
    .update(`${data.url}|${result.riskScore}|${result.isSafe}`)
    .digest("hex");

  let cipherNotes: string | null = null;
  if (data.encryptedNotes && data.encryptedNotes.trim()) {
    cipherNotes = await encryptNote(data.encryptedNotes.trim(), analysisId);
  }

  return prisma.analysis.create({
    data: {
      id: analysisId,
      url: data.url,
      riskScore: result.riskScore,
      isSafe: result.isSafe,
      recommendation: result.recommendation,
      sha256,
      hmac,
      encryptedNotes: cipherNotes,
      pemilikId: p.id,
      userId: p.id,
    },
  });
}

/**
 * Mengambil satu record Analysis dalam cakupan kepemilikan pengguna aktif.
 * Mengembalikan `null` jika tidak ada atau bukan milik pengguna (anti-IDOR).
 */
export async function ambilAnalysisMilik(p: Pengguna, id: string) {
  return prisma.analysis.findFirst({
    where: {
      id,
      ...cakupanAnalysis(p),
    },
    include: {
      indicators: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

/**
 * Menghapus Analysis dalam cakupan kepemilikan pengguna secara atomik via `deleteMany`.
 * Mengembalikan `true` bila terhapus, atau `false` bila tidak ada / milik pengguna lain.
 */
export async function hapusAnalysisMilik(
  p: Pengguna,
  id: string
): Promise<boolean> {
  const hasil = await prisma.analysis.deleteMany({
    where: {
      id,
      ...cakupanAnalysis(p),
    },
  });
  return hasil.count > 0;
}

const SkemaCariAnalyses = z.string().trim().max(50);

/**
 * Pencarian publik Analysis aman (`isSafe = true`) berdasarkan kata kunci `q`
 * menggunakan query builder terparameterisasi Prisma (`contains`, `mode: "insensitive"`, `take: 50`).
 */
export async function cariAnalysesAman(rawQ: string) {
  const parsed = SkemaCariAnalyses.safeParse(rawQ);
  if (!parsed.success) {
    return [];
  }
  const q = parsed.data;

  return prisma.analysis.findMany({
    where: {
      isSafe: true,
      ...(q
        ? {
            OR: [
              { url: { contains: q, mode: "insensitive" } },
              { recommendation: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      indicators: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
}
