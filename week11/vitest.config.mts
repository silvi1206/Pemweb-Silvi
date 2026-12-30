import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => ({
  plugins: [tsconfigPaths(), react()],
  test: {
    unstubGlobals: true,
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "app/**/actions.ts"],
      exclude: ["lib/prisma.ts", "lib/auth.ts", "**/*.test.ts"],
      reporter: ["text", "html"],
      thresholds: {
        lines: 70,
        branches: 60,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: [
            "{lib,app,components}/**/*.test.{ts,tsx}",
            "tests/crypto/**/*.test.ts",
            "tests/eksternal/**/*.test.ts",
            "tests/api/item-idor.test.ts",
            "tests/api/cuaca.test.ts",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "integrasi",
          include: ["tests/integrasi/**/*.test.ts"],
          env: loadEnv(mode, process.cwd(), ""),
          setupFiles: ["./tests/setup-integrasi.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
}));
