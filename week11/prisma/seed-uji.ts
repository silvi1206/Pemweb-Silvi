import { prisma } from "@/lib/prisma";
import {
  bersihkanDb,
  buatAkunUji,
  buatAnalysisUji,
  ID_ANALYSIS_P1,
  ID_ANALYSIS_P2,
} from "../tests/fixture";

async function main() {
  await bersihkanDb();
  const p1 = await buatAkunUji("pengguna1", "PENGGUNA");
  const p2 = await buatAkunUji("pengguna2", "PENGGUNA");
  await buatAkunUji("admin", "ADMIN");

  await buatAnalysisUji(p1.id, "https://portal-kampus.uji.local/panduan", {
    id: ID_ANALYSIS_P1,
    riskScore: 10,
    isSafe: true,
    recommendation: "Tautan aman sintetis milik pengguna1.",
  });

  await buatAnalysisUji(p2.id, "https://rahasia-p2.uji.local/komposter-kampus", {
    id: ID_ANALYSIS_P2,
    riskScore: 15,
    isSafe: true,
    recommendation: "Komposter kampus privat milik pengguna2.",
  });

  console.log("Seed uji selesai: 3 akun dan 2 analysis sintetis.");
}

main()
  .catch((err) => {
    console.error("Gagal menjalankan seed uji:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
