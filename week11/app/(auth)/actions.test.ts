import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`REDIRECT:${target}`);
  }),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      signUpEmail: vi.fn(),
      signInEmail: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));

import { auth } from "@/lib/auth";
import { daftar, keluar, masuk } from "./actions";

function fd(obj: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj)) f.set(k, v);
  return f;
}

describe("Server Actions Autentikasi (app/(auth)/actions.ts)", () => {
  it("daftar menolak data tidak valid dan mengarahkan ke /dasbor saat sukses", async () => {
    const gagal = await daftar(
      {},
      fd({ name: "A", email: "bukan-email", password: "123" })
    );
    expect(gagal.galat).toBeDefined();

    vi.mocked(auth.api.signUpEmail).mockResolvedValueOnce({} as never);
    await expect(
      daftar(
        {},
        fd({
          name: "Pengguna Uji",
          email: "baru@uji.local",
          password: "SandiUji-2026!",
        })
      )
    ).rejects.toThrow("REDIRECT:/dasbor");
  });

  it("masuk menolak masukan tidak valid, menangani galat server, dan mengarahkan ke /dasbor saat sah", async () => {
    const gagal = await masuk({}, fd({ email: "salah", password: "" }));
    expect(gagal.galat).toBe("Email atau kata sandi salah.");

    vi.mocked(auth.api.signInEmail).mockRejectedValueOnce(new Error("db down"));
    const galatServer = await masuk(
      {},
      fd({ email: "p1@uji.local", password: "SandiUji-2026!" })
    );
    expect(galatServer.galat).toBeDefined();

    vi.mocked(auth.api.signInEmail).mockResolvedValueOnce({} as never);
    await expect(
      masuk({}, fd({ email: "p1@uji.local", password: "SandiUji-2026!" }))
    ).rejects.toThrow("REDIRECT:/dasbor");
  });

  it("keluar selalu mengarahkan ke /masuk", async () => {
    vi.mocked(auth.api.signOut).mockResolvedValueOnce({} as never);
    await expect(keluar()).rejects.toThrow("REDIRECT:/masuk");

    vi.mocked(auth.api.signOut).mockRejectedValueOnce(new Error("expired"));
    await expect(keluar()).rejects.toThrow("REDIRECT:/masuk");
  });
});
