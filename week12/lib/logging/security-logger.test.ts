import { describe, expect, it, vi } from "vitest";
import {
  catatKejadian,
  extractSourceIp,
  logSecurityEvent,
} from "./security-logger";

describe("Security Logger (lib/logging/security-logger.ts)", () => {
  it("mencatat event JSON terstruktur dan menyensor field sensitif secara otomatis", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    logSecurityEvent({
      eventType: "auth.login.failed",
      severity: "MEDIUM",
      outcome: "failure",
      sourceIp: "127.0.0.1",
      details: {
        password: "rahasia-tidak-boleh-tampil",
        token: "tok-123",
        cookie: "sid=abc",
        catatanPanjang: "x".repeat(350),
        rute: "/sign-in/email",
      },
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(parsed.event_type).toBe("auth.login.failed");
    expect(parsed.details.password).toBe("[REDACTED]");
    expect(parsed.details.token).toBe("[REDACTED]");
    expect(parsed.details.cookie).toBe("[REDACTED]");
    expect(parsed.details.catatanPanjang.endsWith("...")).toBe(true);
    expect(parsed.details.rute).toBe("/sign-in/email");
    spy.mockRestore();
  });

  it("catatKejadian memetakan akses_ditolak ke authz.access.denied dan kejadian lain ke api.analysis.mutated", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    catatKejadian("akses_ditolak", {
      userId: "u-budi",
      itemId: "id-1",
      rute: "PATCH /api/v1/analyses/[id]",
    });
    catatKejadian("ubah_item", { userId: "u-ani", rute: "PATCH /api/v1/analyses/[id]" });

    const log1 = JSON.parse(String(spy.mock.calls[0]?.[0]));
    const log2 = JSON.parse(String(spy.mock.calls[1]?.[0]));
    expect(log1.event_type).toBe("authz.access.denied");
    expect(log1.outcome).toBe("blocked");
    expect(log2.event_type).toBe("api.analysis.mutated");
    expect(log2.outcome).toBe("success");
    spy.mockRestore();
  });

  it("extractSourceIp memprioritaskan x-real-ip, lalu x-forwarded-for, lalu fallback 127.0.0.1", () => {
    expect(
      extractSourceIp(
        new Request("http://localhost/", { headers: { "x-real-ip": "10.0.0.1" } })
      )
    ).toBe("10.0.0.1");
    expect(
      extractSourceIp(
        new Request("http://localhost/", {
          headers: { "x-forwarded-for": "198.51.100.7, 10.0.0.2" },
        })
      )
    ).toBe("198.51.100.7");
    expect(extractSourceIp(new Request("http://localhost/"))).toBe("127.0.0.1");
  });
});
