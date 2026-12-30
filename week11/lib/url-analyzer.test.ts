import { describe, expect, it } from "vitest";
import { analyzeUrl } from "./url-analyzer";

describe("analyzeUrl (lib/url-analyzer.ts)", () => {
  it("menilai domain whitelist HTTPS sebagai aman dengan riskScore 0", () => {
    const res = analyzeUrl("https://klikbca.com/beranda");
    expect(res.isSafe).toBe(true);
    expect(res.riskScore).toBe(0);
    expect(res.protocol.isHttps).toBe(true);
  });

  it("menilai URL HTTPS non-whitelist sebagai aman dengan riskScore 15", () => {
    const res = analyzeUrl("https://portal.universitaspertamina.ac.id/beranda");
    expect(res.isSafe).toBe(true);
    expect(res.riskScore).toBe(15);
    expect(res.protocol.isHttps).toBe(true);
  });

  it("mendeteksi URL HTTP + TLD murah + kata pancingan + .apk sebagai berbahaya", () => {
    const res = analyzeUrl(
      "http://klaim-hadiah-login-verifikasi.xyz/undangan.apk"
    );
    expect(res.isSafe).toBe(false);
    expect(res.riskScore).toBeGreaterThanOrEqual(70);
    expect(res.protocol.isHttps).toBe(false);
    expect(res.domainCheck.isSuspicious).toBe(true);
    expect(res.extensionCheck.isDangerous).toBe(true);
  });

  it("menilai URL HTTP tanpa TLD murah/APK di rentang mencurigakan", () => {
    const res = analyzeUrl("http://contoh-biasa.example.org/info");
    expect(res.isSafe).toBe(false);
    expect(res.riskScore).toBe(35);
    expect(res.protocol.isHttps).toBe(false);
  });
});
