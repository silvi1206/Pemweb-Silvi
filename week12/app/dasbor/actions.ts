"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { buatAnalysisMilik, hapusAnalysisMilik } from "@/lib/layanan/analyses";

export interface StatusAksiDasbor {
  sukses?: boolean;
  pesan?: string;
}

const SkemaBuatAnalysisDasbor = z.object({
  url: z
    .string()
    .trim()
    .url("Format URL tidak valid.")
    .refine(
      (u) => u.startsWith("http://") || u.startsWith("https://"),
      "URL wajib diawali http:// atau https://"
    ),
  encryptedNotes: z
    .string()
    .trim()
    .max(500, "Catatan maksimal 500 karakter.")
    .optional(),
});

const SkemaIdAnalysis = z.string().uuid("ID analisis harus berupa UUID valid.");

function safeRevalidate() {
  try {
    revalidatePath("/dasbor");
    revalidateTag("analyses", "max");
  } catch {
    // Abaikan saat dipanggil di luar Next.js request store (misal Vitest)
  }
}

export async function buatAnalysis(
  _prevState: StatusAksiDasbor,
  formData: FormData
): Promise<StatusAksiDasbor> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return {
      sukses: false,
      pesan: "Silakan masuk terlebih dahulu.",
    };
  }

  if (!boleh(pengguna, "analysis:buat")) {
    return {
      sukses: false,
      pesan: "Anda tidak memiliki izin membuat analisis baru.",
    };
  }

  const parsed = SkemaBuatAnalysisDasbor.safeParse({
    url: formData.get("url"),
    encryptedNotes: formData.get("encryptedNotes") || undefined,
  });

  if (!parsed.success) {
    return {
      sukses: false,
      pesan: parsed.error.issues[0]?.message ?? "Data analisis tidak valid.",
    };
  }

  await buatAnalysisMilik(pengguna, parsed.data);
  safeRevalidate();

  return {
    sukses: true,
    pesan: "Analisis URL berhasil dibuat dan disimpan ke dasbor Anda.",
  };
}

export async function hapusAnalysis(
  _prevState: StatusAksiDasbor,
  formData: FormData
): Promise<StatusAksiDasbor> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return {
      sukses: false,
      pesan: "Silakan masuk terlebih dahulu.",
    };
  }

  const rawId = formData.get("id");
  const parsedId = SkemaIdAnalysis.safeParse(rawId);
  if (!parsedId.success) {
    return {
      sukses: false,
      pesan: "Analisis tidak ditemukan.",
    };
  }

  const terhapus = await hapusAnalysisMilik(pengguna, parsedId.data);
  if (!terhapus) {
    return {
      sukses: false,
      pesan: "Analisis tidak ditemukan.",
    };
  }

  safeRevalidate();

  return {
    sukses: true,
    pesan: "Analisis berhasil dihapus.",
  };
}
