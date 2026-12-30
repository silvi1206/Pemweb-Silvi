import fs from "node:fs";
import path from "node:path";

const envTestPath = path.resolve(process.cwd(), ".env.test");
if (!fs.existsSync(envTestPath)) {
  console.error("Gagal: berkas .env.test tidak ditemukan.");
  process.exit(1);
}

const rawUrl = process.env.DATABASE_URL ?? "";
if (!rawUrl) {
  console.error("Gagal: DATABASE_URL tidak ditemukan pada lingkungan uji.");
  process.exit(1);
}

let dbName = "";
try {
  const parsed = new URL(rawUrl);
  dbName = parsed.pathname.replace(/^\/+/, "");
} catch {
  console.error("Gagal: format DATABASE_URL tidak valid.");
  process.exit(1);
}

if (!dbName.includes("_uji")) {
  console.error(
    "Gagal: nama basis data pada DATABASE_URL wajib memuat '_uji' agar tidak menyentuh basis data pengembangan."
  );
  process.exit(1);
}

console.log("Penjaga basis data uji OK: target mengarah ke basis data *_uji.");
