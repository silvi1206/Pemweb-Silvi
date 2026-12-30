import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Pengguna, Peran } from "@/lib/otorisasi";

/**
 * Mengambil sesi pengguna aktif dari Better Auth (terverifikasi ke PostgreSQL).
 * Dibungkus React `cache()` agar dalam satu render permintaan tidak melakukan query ganda.
 * Peran selain "ADMIN" dipetakan tegas menjadi "PENGGUNA" (fail-safe).
 */
export const ambilSesi = cache(async (): Promise<Pengguna | null> => {
  const sesi = await auth.api.getSession({
    headers: await headers(),
  });

  if (!sesi?.user) {
    return null;
  }

  const rawRole = (sesi.user as { role?: unknown }).role;
  const peran: Peran = rawRole === "ADMIN" ? "ADMIN" : "PENGGUNA";

  return {
    id: sesi.user.id,
    peran,
    email: sesi.user.email,
    name: sesi.user.name,
  };
});

/**
 * Memastikan halaman/komponen hanya dapat diakses oleh pengguna yang terautentikasi.
 * Mengalihkan secara tegas ke `/masuk` bila sesi tidak valid atau kosong.
 */
export async function sesiWajib(): Promise<Pengguna> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    redirect("/masuk");
  }
  return pengguna;
}
