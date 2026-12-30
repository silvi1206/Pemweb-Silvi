import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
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
      getSession: vi.fn(),
    },
  },
}));

import { auth } from "@/lib/auth";
import { ambilSesi, sesiWajib } from "./dal";

const mockedGetSession = vi.mocked(auth.api.getSession);

describe("Data Access Layer Sesi (lib/dal.ts)", () => {
  it("ambilSesi mengembalikan null saat sesi tidak ada", async () => {
    mockedGetSession.mockResolvedValueOnce(null);
    expect(await ambilSesi()).toBeNull();
  });

  it("ambilSesi memetakan peran ADMIN dan fail-safe ke PENGGUNA untuk peran selain ADMIN", async () => {
    mockedGetSession.mockResolvedValueOnce({
      user: {
        id: "u-admin",
        email: "admin@uji.local",
        name: "Admin",
        role: "ADMIN",
      },
    } as never);
    expect(await ambilSesi()).toEqual({
      id: "u-admin",
      peran: "ADMIN",
      email: "admin@uji.local",
      name: "Admin",
    });

    mockedGetSession.mockResolvedValueOnce({
      user: {
        id: "u-1",
        email: "p1@uji.local",
        name: "P1",
        role: "SUPERUSER_PALSU",
      },
    } as never);
    expect((await ambilSesi())?.peran).toBe("PENGGUNA");
  });

  it("sesiWajib mengarahkan ke /masuk saat sesi kosong dan mengembalikan pengguna saat sah", async () => {
    mockedGetSession.mockResolvedValueOnce(null);
    await expect(sesiWajib()).rejects.toThrow("REDIRECT:/masuk");

    mockedGetSession.mockResolvedValueOnce({
      user: { id: "u-1", email: "p1@uji.local", name: "P1", role: "PENGGUNA" },
    } as never);
    expect((await sesiWajib()).id).toBe("u-1");
  });
});
