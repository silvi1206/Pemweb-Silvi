import { describe, expect, it } from "vitest";
import { boleh, cakupanAnalysis, type Izin, type Pengguna } from "./otorisasi";

const PENGGUNA: Pengguna = { id: "u-1", peran: "PENGGUNA" };
const ADMIN: Pengguna = { id: "u-admin", peran: "ADMIN" };

describe("Matriks Akses RBAC CyberShield (lib/otorisasi.ts)", () => {
  it.each<[string, Pengguna | null, Izin, boolean]>([
    ["TAMU", null, "analysis:buat", false],
    ["TAMU", null, "analysis:kelola-semua", false],
    ["TAMU", null, "pengguna:lihat", false],
    ["TAMU", null, "pengguna:ubah-peran", false],
    ["PENGGUNA", PENGGUNA, "analysis:buat", true],
    ["PENGGUNA", PENGGUNA, "analysis:kelola-semua", false],
    ["PENGGUNA", PENGGUNA, "pengguna:lihat", false],
    ["PENGGUNA", PENGGUNA, "pengguna:ubah-peran", false],
    ["ADMIN", ADMIN, "analysis:buat", true],
    ["ADMIN", ADMIN, "analysis:kelola-semua", true],
    ["ADMIN", ADMIN, "pengguna:lihat", true],
    ["ADMIN", ADMIN, "pengguna:ubah-peran", true],
  ])("%s, izin %s: %s", (_, pengguna, izin, harapan) => {
    expect(boleh(pengguna, izin)).toBe(harapan);
  });

  it("cakupanAnalysis membatasi PENGGUNA pada pemilikId miliknya dan membebaskan ADMIN", () => {
    expect(cakupanAnalysis(PENGGUNA)).toEqual({ pemilikId: "u-1" });
    expect(cakupanAnalysis(ADMIN)).toEqual({});
  });
});
