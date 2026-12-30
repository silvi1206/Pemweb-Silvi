import { Suspense } from "react";
import { sesiWajib } from "@/lib/dal";
import { daftarAnalysisMilik } from "@/lib/layanan/analyses";
import FormBuatAnalysis from "./form-buat-analysis";
import FormHapusAnalysis from "./form-hapus-analysis";
import TombolKeluar from "@/components/TombolKeluar";

async function KontenDasbor() {
  const pengguna = await sesiWajib();
  const daftar = await daftarAnalysisMilik(pengguna);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F1DDE3] bg-white p-6 shadow-sm">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#C65373]">
            Dasbor Terproteksi — Peran: {pengguna.peran}
          </p>
          <h1 className="text-2xl font-black text-[#29242A] mt-1">
            Halo, {pengguna.name ?? pengguna.email ?? pengguna.id}
          </h1>
          <p className="text-sm text-[#766B70] mt-1">
            {pengguna.peran === "ADMIN"
              ? "Anda melihat seluruh data analisis pengguna (izin analysis:kelola-semua)."
              : "Anda hanya melihat dan mengelola data analisis milik akun Anda sendiri."}
          </p>
        </div>
        <TombolKeluar />
      </div>

      <FormBuatAnalysis />

      <section className="rounded-2xl border border-[#F1DDE3] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-[#29242A]">
            Daftar Analisis dalam Cakupan Anda ({daftar.length})
          </h2>
        </div>

        {daftar.length === 0 ? (
          <p className="text-sm text-[#766B70] py-6 text-center">
            Belum ada analisis URL dalam cakupan akun Anda.
          </p>
        ) : (
          <ul className="divide-y divide-[#F1DDE3]">
            {daftar.map((item) => (
              <li
                key={item.id}
                className="py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm text-[#29242A] break-all">
                    {item.url}
                  </p>
                  <p className="text-xs text-[#766B70] mt-1">
                    Skor Risiko: <strong>{item.riskScore}</strong> · Status:{" "}
                    <strong>{item.isSafe ? "Aman" : "Berisiko"}</strong>
                    {item.pemilikEmail ? ` · Pemilik: ${item.pemilikEmail}` : ""}
                  </p>
                  <p className="text-[11px] text-[#766B70] mt-0.5 font-mono">
                    ID: {item.id}
                  </p>
                </div>
                <FormHapusAnalysis id={item.id} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function HalamanDasbor() {
  return (
    <main>
      <Suspense
        fallback={
          <div className="max-w-5xl mx-auto px-4 py-12 text-sm text-[#766B70]">
            Memuat dasbor terproteksi...
          </div>
        }
      >
        <KontenDasbor />
      </Suspense>
    </main>
  );
}
