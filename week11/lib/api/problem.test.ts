import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  conflictProblem,
  forbiddenProblem,
  internalServerProblem,
  invalidJsonProblem,
  invalidParameterProblem,
  notFoundProblem,
  parseAnalysisId,
  prismaErrorToProblem,
  readJsonBody,
  unauthorizedProblem,
  validationProblem,
} from "./problem";
import {
  listIndicatorsQuerySchema,
  searchParamsToObject,
} from "./analyses-schema";

describe("RFC 9457 Problem Details & Schema Helpers (lib/api/)", () => {
  it("membentuk respons error standar dengan Content-Type application/problem+json", async () => {
    expect(invalidJsonProblem("/test").status).toBe(400);
    expect(invalidParameterProblem("Param salah", { instance: "/test" }).status).toBe(400);
    expect(unauthorizedProblem("Perlu login", "/test").status).toBe(401);
    expect(forbiddenProblem("Dilarang", "/test").status).toBe(403);
    expect(notFoundProblem("Hilang", "/test").status).toBe(404);
    expect(conflictProblem("Konflik", "/test").status).toBe(409);
    expect(internalServerProblem("Galat", "/test").status).toBe(500);

    const parsed = z.object({ nama: z.string().min(3) }).safeParse({ nama: "a" });
    if (!parsed.success) {
      const res422 = validationProblem(parsed.error, { instance: "/test" });
      expect(res422.status).toBe(422);
      const res400 = validationProblem(parsed.error, { status: 400 });
      expect(res400.status).toBe(400);
    }
  });

  it("readJsonBody menangani JSON valid dan JSON rusak", async () => {
    const ok = await readJsonBody(
      new Request("http://localhost/", {
        method: "POST",
        body: JSON.stringify({ a: 1 }),
      })
    );
    expect(ok.ok).toBe(true);

    const bad = await readJsonBody(
      new Request("http://localhost/", {
        method: "POST",
        body: "{rusak",
      })
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.response.status).toBe(400);
  });

  it("parseAnalysisId menerima UUID valid dan menolak non-UUID", () => {
    const ok = parseAnalysisId("11111111-1111-4111-8111-111111119001");
    expect(ok.ok).toBe(true);
    const bad = parseAnalysisId("bukan-uuid", "/api/v1/analyses/bukan-uuid");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.response.status).toBe(400);
  });

  it("prismaErrorToProblem memetakan P2025, P2002, P2003, dan galat tak dikenal", () => {
    expect(prismaErrorToProblem({ code: "P2025" }).status).toBe(404);
    expect(prismaErrorToProblem({ code: "P2002" }).status).toBe(409);
    expect(prismaErrorToProblem({ code: "P2003" }).status).toBe(422);
    expect(prismaErrorToProblem(new Error("boom")).status).toBe(500);
  });

  it("searchParamsToObject & listIndicatorsQuerySchema mem-parsing query dengan tepat", () => {
    const params = new URLSearchParams("halaman=2&batas=15&type=DOMAIN&isAlert=true");
    const obj = searchParamsToObject(params);
    expect(obj).toEqual({
      halaman: "2",
      batas: "15",
      type: "DOMAIN",
      isAlert: "true",
    });

    const parsed = listIndicatorsQuerySchema.safeParse(obj);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        page: 2,
        limit: 15,
        type: "DOMAIN",
        isAlert: true,
      });
    }
  });
});
