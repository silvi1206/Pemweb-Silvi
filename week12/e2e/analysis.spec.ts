import { expect, test } from "@playwright/test";

test.use({ storageState: "playwright/.auth/pengguna1.json" });

test("pengguna menambah analisis URL lewat formulir dasbor dan melihatnya di riwayat publik", async ({
  page,
}) => {
  const urlBaru = "https://lampu-taman-surya.uji.local/pemantauan";

  await page.goto("/dasbor");
  await page.getByLabel("URL Target").fill(urlBaru);
  await page
    .getByLabel("Catatan Privat (Opsional, Terenkripsi AEAD AES-256-GCM)")
    .fill("Data sintetis dari uji E2E Playwright.");
  await page.getByRole("button", { name: "Simpan Analisis" }).click();

  await expect(
    page.getByText("Analisis URL berhasil dibuat dan disimpan ke dasbor Anda.")
  ).toBeVisible();
  await expect(page.getByText(urlBaru)).toBeVisible();

  await page.goto("/history");
  await expect(page.getByRole("heading", { name: urlBaru })).toBeVisible();
});
