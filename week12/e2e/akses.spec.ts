import { expect, test } from "@playwright/test";

const ID_ANALYSIS_P2 = "22222222-2222-4222-8222-222222229002";

test.describe("tanpa login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("halaman dasbor tambah analisis dialihkan ke /masuk", async ({
    page,
  }) => {
    await page.goto("/dasbor");
    await expect(page).toHaveURL(/\/masuk/);
  });

  test("POST /api/v1/analyses ditolak 401 dan tidak menambah item baru di basis data", async ({
    page,
  }) => {
    const urlTanpaSesi = "https://tanpa-sesi-ilegal.uji.local/uji";

    const res = await page.request.post("/api/v1/analyses", {
      data: {
        url: urlTanpaSesi,
        riskScore: 20,
        isSafe: true,
        recommendation: "Seharusnya ditolak karena tanpa sesi.",
        sha256: "a".repeat(64),
        hmac: "b".repeat(64),
      },
    });
    expect(res.status()).toBe(401);

    // Pastikan tidak ada baris baru yang masuk ke basis data
    const cek = await page.request.get(
      `/api/v1/analyses?q=${encodeURIComponent("tanpa-sesi-ilegal")}`
    );
    expect(cek.status()).toBe(200);
    const body = (await cek.json()) as { data: unknown[] };
    expect(body.data).toEqual([]);
  });
});

test.describe("sebagai pengguna1", () => {
  test.use({ storageState: "playwright/.auth/pengguna1.json" });

  test("peran salah: GET /api/v1/pengguna ditolak 403 tanpa bocor email", async ({
    page,
  }) => {
    const res = await page.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(403);
    expect(await res.text()).not.toContain("@uji.local");
  });

  test("objek milik pengguna2 menghasilkan 404 tanpa data", async ({ page }) => {
    const res = await page.request.get(`/api/v1/analyses/${ID_ANALYSIS_P2}`);
    expect(res.status()).toBe(404);
    const teks = await res.text();
    expect(teks).not.toContain("Komposter kampus");
    expect(teks).not.toContain("komposter-kampus");
  });
});

test.describe("sebagai admin (kontrol positif)", () => {
  test.use({ storageState: "playwright/.auth/admin.json" });

  test("GET /api/v1/pengguna dapat dibaca dengan status 200", async ({
    page,
  }) => {
    const res = await page.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { data: Array<{ email: string }> };
    expect(body.data.length).toBeGreaterThanOrEqual(3);
  });
});
