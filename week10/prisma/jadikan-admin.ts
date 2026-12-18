import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
  console.error("Penggunaan: npx tsx prisma/jadikan-admin.ts <email>");
  process.exit(1);
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, role: true },
  });

  if (!existing) {
    console.error(`Pengguna dengan email "${email}" tidak ditemukan.`);
    process.exit(1);
  }

  const updated = await prisma.user.update({
    where: { email },
    data: { role: "ADMIN" },
    select: { id: true, email: true, name: true, role: true },
  });

  console.log(
    `Berhasil mempromosikan ${updated.email} (${updated.id}) menjadi peran ${updated.role}.`
  );
}

main()
  .catch((err) => {
    console.error("Gagal mempromosikan pengguna menjadi ADMIN:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
