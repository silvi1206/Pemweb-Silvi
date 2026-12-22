import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import {
  forbiddenProblem,
  prismaErrorToProblem,
  unauthorizedProblem,
} from "@/lib/api/problem";

const ROUTE_PATH = "/api/v1/pengguna";

/**
 * GET /api/v1/pengguna
 * Endpoint khusus ADMIN (Modul 10):
 * - Tanpa sesi valid -> 401 Unauthorized (RFC 9457)
 * - Peran bukan ADMIN (tidak punya izin "pengguna:lihat") -> 403 Forbidden (RFC 9457)
 * - Peran ADMIN -> 200 OK dengan DTO minimal { id, name, email, role }
 */
export async function GET() {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return unauthorizedProblem(
      "Autentikasi diperlukan untuk mengakses daftar pengguna.",
      ROUTE_PATH
    );
  }

  if (!boleh(pengguna, "pengguna:lihat")) {
    return forbiddenProblem(
      "Akses ditolak: hanya peran ADMIN yang memiliki izin melihat daftar pengguna.",
      ROUTE_PATH
    );
  }

  try {
    const daftarPengguna = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json({ data: daftarPengguna }, { status: 200 });
  } catch (error) {
    console.error("Error GET /api/v1/pengguna:", error);
    return prismaErrorToProblem(error, ROUTE_PATH);
  }
}
