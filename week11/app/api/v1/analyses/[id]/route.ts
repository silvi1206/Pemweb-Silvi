import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { cakupanAnalysis } from "@/lib/otorisasi";
import { hapusAnalysisMilik } from "@/lib/layanan/analyses";
import { catatKejadian } from "@/lib/logging/security-logger";
import { encryptNote, decryptNote } from "@/lib/crypto/aead";
import { patchAnalysisApiSchema } from "@/lib/api/analyses-schema";
import {
  conflictProblem,
  internalServerProblem,
  notFoundProblem,
  parseAnalysisId,
  prismaErrorToProblem,
  readJsonBody,
  unauthorizedProblem,
  validationProblem,
} from "@/lib/api/problem";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function revalidateAnalysesTag() {
  try {
    revalidateTag("analyses", "max");
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes("static generation store") ||
        err.message.includes("incrementalCache"))
    ) {
      return;
    }
    throw err;
  }
}

function getPrismaErrorCode(error: unknown): string | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return null;
}

/**
 * GET /api/v1/analyses/[id]
 * Mengambil detail satu analisis dalam cakupan kepemilikan pengguna aktif (Modul 10):
 * - Tanpa sesi -> 401 Unauthorized
 * - ID bukan UUID -> 400 Bad Request
 * - Tidak ada atau milik pengguna lain -> 404 Not Found (mencegah enumerasi eksistensi ID)
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id: rawId } = await params;
  const instance = `/api/v1/analyses/${rawId}`;

  const pengguna = await ambilSesi();
  if (!pengguna) {
    return unauthorizedProblem(
      "Autentikasi diperlukan untuk membaca detail analisis.",
      instance
    );
  }

  const idResult = parseAnalysisId(rawId, instance);
  if (!idResult.ok) {
    return idResult.response;
  }

  try {
    const analysis = await prisma.analysis.findFirst({
      where: {
        id: idResult.id,
        ...cakupanAnalysis(pengguna),
      },
      include: {
        indicators: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!analysis) {
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }

    let decryptedNotes: string | null = null;
    if (analysis.encryptedNotes) {
      try {
        decryptedNotes = await decryptNote(analysis.encryptedNotes, analysis.id);
      } catch {
        return internalServerProblem(
          "Integritas data catatan terenkripsi tidak valid atau kunci salah.",
          instance
        );
      }
    }

    return NextResponse.json(
      {
        data: {
          ...analysis,
          encryptedNotes: decryptedNotes,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error GET /api/v1/analyses/[id]:", error);
    return prismaErrorToProblem(error, instance);
  }
}

/**
 * PATCH /api/v1/analyses/[id]
 * Pembaruan parsial data analisis dalam cakupan kepemilikan pengguna aktif (Modul 10).
 */
export async function PATCH(request: Request, { params }: RouteContext) {
  const { id: rawId } = await params;
  const instance = `/api/v1/analyses/${rawId}`;

  const pengguna = await ambilSesi();
  if (!pengguna) {
    return unauthorizedProblem(
      "Autentikasi diperlukan untuk memperbarui data analisis.",
      instance
    );
  }

  const idResult = parseAnalysisId(rawId, instance);
  if (!idResult.ok) {
    return idResult.response;
  }

  const bodyResult = await readJsonBody(request, instance);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsedBody = patchAnalysisApiSchema.safeParse(bodyResult.data);
  if (!parsedBody.success) {
    return validationProblem(parsedBody.error, {
      status: 422,
      detail:
        "Validasi pembaruan analisis gagal. Kirim minimal satu field valid tanpa field tak dikenal.",
      instance,
    });
  }

  try {
    const data = parsedBody.data;
    const updateData: Prisma.AnalysisUpdateManyMutationInput = {};

    if (data.url !== undefined) {
      updateData.url = data.url;
    }
    if (data.riskScore !== undefined) {
      updateData.riskScore = Math.round(data.riskScore);
    }
    if (data.isSafe !== undefined) {
      updateData.isSafe = data.isSafe;
    }
    if (data.recommendation !== undefined) {
      updateData.recommendation = data.recommendation;
    }
    if (data.sha256 !== undefined) {
      updateData.sha256 = data.sha256;
    }
    if (data.hmac !== undefined) {
      updateData.hmac = data.hmac;
    }

    let normalizedNotes: string | null | undefined = undefined;
    if (data.encryptedNotes !== undefined) {
      if (data.encryptedNotes && data.encryptedNotes.trim()) {
        normalizedNotes = data.encryptedNotes.trim();
        updateData.encryptedNotes = await encryptNote(
          normalizedNotes,
          idResult.id
        );
      } else {
        normalizedNotes = null;
        updateData.encryptedNotes = null;
      }
    }

    const cakupan = pengguna.peran === "ADMIN" ? {} : { pemilikId: pengguna.id };
    const { count } = await prisma.analysis.updateMany({
      where: {
        id: idResult.id,
        ...cakupan,
      },
      data: updateData,
    });

    if (count === 0) {
      catatKejadian("akses_ditolak", {
        userId: pengguna.id,
        itemId: idResult.id,
        rute: "PATCH /api/v1/analyses/[id]",
      });
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }

    revalidateAnalysesTag();

    const updated =
      typeof prisma.analysis.findUnique === "function"
        ? await prisma.analysis.findUnique({
            where: { id: idResult.id },
            include: {
              indicators: {
                orderBy: { createdAt: "asc" },
              },
            },
          })
        : null;

    if (!updated) {
      return NextResponse.json(
        {
          data: {
            id: idResult.id,
            ...updateData,
            ...(normalizedNotes !== undefined
              ? { encryptedNotes: normalizedNotes }
              : {}),
          },
        },
        { status: 200 }
      );
    }

    let responseNotes: string | null = null;
    if (normalizedNotes !== undefined) {
      responseNotes = normalizedNotes;
    } else if (updated.encryptedNotes) {
      try {
        responseNotes = await decryptNote(updated.encryptedNotes, updated.id);
      } catch {
        responseNotes = "[Gagal Dekripsi: Format Tidak Valid / Belum Dimigrasi]";
      }
    }

    return NextResponse.json(
      {
        data: {
          ...updated,
          encryptedNotes: responseNotes,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const code = getPrismaErrorCode(error);
    if (code === "P2025") {
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }
    console.error("Error PATCH /api/v1/analyses/[id]:", error);
    return prismaErrorToProblem(error, instance);
  }
}

/**
 * DELETE /api/v1/analyses/[id]
 * Menghapus record analisis dalam cakupan kepemilikan pengguna aktif (Modul 10):
 * - Tanpa sesi -> 401 Unauthorized
 * - Format ID salah -> 400 Bad Request
 * - Tidak ditemukan atau milik pengguna lain (IDOR) -> 404 Not Found
 * - Memiliki relasi AnalysisIndicator (> 0) atau P2003 -> 409 Conflict
 * - Terhapus oleh pemilik atau ADMIN -> 204 No Content
 */
export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id: rawId } = await params;
  const instance = `/api/v1/analyses/${rawId}`;

  const pengguna = await ambilSesi();
  if (!pengguna) {
    return unauthorizedProblem(
      "Autentikasi diperlukan untuk menghapus data analisis.",
      instance
    );
  }

  const idResult = parseAnalysisId(rawId, instance);
  if (!idResult.ok) {
    return idResult.response;
  }

  try {
    const existing = await prisma.analysis.findFirst({
      where: {
        id: idResult.id,
        ...cakupanAnalysis(pengguna),
      },
      select: {
        id: true,
        _count: {
          select: {
            indicators: true,
          },
        },
      },
    });

    if (!existing) {
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }

    if (existing._count.indicators > 0) {
      return conflictProblem(
        `Data analisis tidak dapat dihapus karena masih memiliki ${existing._count.indicators} indikator keamanan yang berelasi.`,
        instance
      );
    }

    const terhapus = await hapusAnalysisMilik(pengguna, idResult.id);
    if (!terhapus) {
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }

    revalidateAnalysesTag();

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    const code = getPrismaErrorCode(error);
    if (code === "P2025") {
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }
    if (code === "P2003") {
      return conflictProblem(
        "Data analisis tidak dapat dihapus karena masih direferensikan oleh resource lain.",
        instance
      );
    }
    console.error("Error DELETE /api/v1/analyses/[id]:", error);
    return prismaErrorToProblem(error, instance);
  }
}
