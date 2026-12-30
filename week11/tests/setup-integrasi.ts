import { afterAll, vi } from "vitest";
import { prisma } from "@/lib/prisma";

// DAL & modul server mengimpor "server-only"; ditiru agar Vitest tidak melempar galat di luar runtime Next.js
vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("_uji")) {
  throw new Error("DATABASE_URL bukan basis data uji. Periksa .env.test.");
}

afterAll(async () => {
  await prisma.$disconnect();
});
