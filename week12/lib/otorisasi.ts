/**
 * Modul Otorisasi RBAC CyberShield (Modul 10 — Tanpa Dependensi Server).
 * Prinsip deny-by-default: izin hanya diberikan jika peran tercantum eksplisit pada matriks IZIN.
 */

export type Peran = "PENGGUNA" | "ADMIN";

export interface Pengguna {
  id: string;
  peran: Peran;
  email?: string;
  name?: string;
}

export const IZIN = {
  "analysis:buat": ["PENGGUNA", "ADMIN"],
  "analysis:kelola-semua": ["ADMIN"],
  "pengguna:lihat": ["ADMIN"],
  "pengguna:ubah-peran": ["ADMIN"],
} as const satisfies Record<string, readonly Peran[]>;

export type Izin = keyof typeof IZIN;

/**
 * Memeriksa apakah pengguna memiliki izin tertentu (deny-by-default).
 */
export function boleh(p: Pengguna | null | undefined, izin: Izin): boolean {
  if (!p) return false;
  const daftarPeran: readonly Peran[] = IZIN[izin];
  return daftarPeran.includes(p.peran);
}

/**
 * Menghasilkan klausa filter Prisma untuk cakupan kepemilikan entitas Analysis.
 * - ADMIN ("analysis:kelola-semua"): {} (seluruh data dalam cakupan)
 * - PENGGUNA lainnya: { pemilikId: p.id } (hanya data milik sendiri)
 */
export function cakupanAnalysis(
  p: Pengguna
): Record<string, never> | { pemilikId: string } {
  if (boleh(p, "analysis:kelola-semua")) {
    return {};
  }
  return { pemilikId: p.id };
}
