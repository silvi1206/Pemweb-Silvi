import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Next.js 16 Proxy — Pengalihan optimistik berbasis keberadaan cookie sesi Better Auth.
 * BUKAN kontrol keamanan tunggal (pencegahan bypass seperti CVE-2025-29927);
 * verifikasi sesi sesungguhnya tetap ditegakkan pada Data Access Layer (`lib/dal.ts`),
 * setiap Server Action, dan setiap Route Handler.
 */
export function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);

  if (!sessionCookie) {
    const masukUrl = new URL("/masuk", request.url);
    return NextResponse.redirect(masukUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dasbor/:path*", "/admin/:path*"],
};
