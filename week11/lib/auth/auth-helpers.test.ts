import { describe, expect, it } from "vitest";
import { hasPermission, requirePermission } from "./rbac";
import { hashPassword, verifyPassword } from "./password";
import { getCanonicalOrigins, validateCsrf } from "./csrf";
import {
  createSessionToken,
  generateRawToken,
  hashSessionToken,
  verifySessionToken,
} from "./session";

describe("Auth Helpers: RBAC, Scrypt Password, CSRF & Session Token", () => {
  it("hasPermission & requirePermission menegakkan deny-by-default", () => {
    expect(hasPermission("guest", "analysis:create")).toBe(false);
    expect(hasPermission("user", "analysis:create")).toBe(true);
    expect(hasPermission("user", "analysis:delete")).toBe(false);
    expect(hasPermission("admin", "analysis:delete")).toBe(true);

    expect(() => requirePermission({ role: "admin" }, "analysis:delete")).not.toThrow();
    expect(() => requirePermission({ role: "guest" }, "analysis:delete")).toThrow(
      /403 Forbidden/
    );
  });

  it("hashPassword & verifyPassword memakai salt acak dan menolak sandi salah/rusak", async () => {
    const h1 = await hashPassword("SandiUji-2026!");
    const h2 = await hashPassword("SandiUji-2026!");
    expect(h1).not.toBe(h2);
    expect(await verifyPassword("SandiUji-2026!", h1)).toBe(true);
    expect(await verifyPassword("Salah-2026!", h1)).toBe(false);
    expect(await verifyPassword("", h1)).toBe(false);
    expect(await verifyPassword("SandiUji-2026!", "format-rusak")).toBe(false);
    await expect(hashPassword("")).rejects.toThrow();
  });

  it("validateCsrf menerima same-origin, menolak cross-origin, Origin null, dan request tanpa header", async () => {
    expect(getCanonicalOrigins()).toContain("http://localhost:3000");

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", {
            method: "POST",
            headers: { origin: "http://localhost:3000" },
          })
        )
      ).valid
    ).toBe(true);

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", {
            method: "POST",
            headers: { origin: "https://situs-lain.test" },
          })
        )
      ).valid
    ).toBe(false);

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", {
            method: "POST",
            headers: { origin: "null" },
          })
        )
      ).valid
    ).toBe(false);

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", {
            method: "POST",
            headers: { referer: "http://localhost:3000/dasbor" },
          })
        )
      ).valid
    ).toBe(true);

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", {
            method: "POST",
            headers: { referer: "https://evil.test/p" },
          })
        )
      ).valid
    ).toBe(false);

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", {
            method: "POST",
            headers: { "x-csrf-protection": "1" },
          })
        )
      ).valid
    ).toBe(true);

    expect(
      (
        await validateCsrf(
          new Request("http://localhost:3000/api/analysis", { method: "POST" })
        )
      ).valid
    ).toBe(false);
  });

  it("session token helpers membangkitkan token 64-hex dan memverifikasi tanda tangan HMAC", () => {
    const raw = generateRawToken();
    expect(raw).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(raw)).toMatch(/^[0-9a-f]{64}$/);

    const signed = createSessionToken({
      userId: "u-1",
      email: "p1@uji.local",
      name: "P1",
      role: "user",
    });
    expect(verifySessionToken(signed)?.userId).toBe("u-1");
    expect(verifySessionToken(`${signed}x`)).toBeNull();
    expect(verifySessionToken("invalid")).toBeNull();
    expect(verifySessionToken("")).toBeNull();
  });
});
