"use client";

import { useActionState } from "react";
import { buatAnalysis, type StatusAksiDasbor } from "./actions";

const initialState: StatusAksiDasbor = {};

export default function FormBuatAnalysis() {
  const [state, formAction, pending] = useActionState(buatAnalysis, initialState);

  return (
    <form
      action={formAction}
      className="rounded-2xl border border-[#F1DDE3] bg-white p-6 shadow-sm space-y-4"
    >
      <div>
        <h2 className="text-lg font-bold text-[#29242A]">
          Tambah Analisis URL Baru
        </h2>
        <p className="text-xs text-[#766B70]">
          Kepemilikan analisis otomatis ditetapkan dari sesi akun aktif Anda di server.
        </p>
      </div>

      {state.pesan && (
        <div
          role={state.sukses ? "status" : "alert"}
          className={`rounded-xl px-4 py-2.5 text-sm font-medium border ${
            state.sukses
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {state.pesan}
        </div>
      )}

      <div>
        <label
          htmlFor="dasbor-url"
          className="block text-sm font-semibold text-[#29242A] mb-1"
        >
          URL Target
        </label>
        <input
          id="dasbor-url"
          name="url"
          type="url"
          required
          placeholder="https://contoh-situs.example.org"
          className="w-full rounded-xl border border-[#F1DDE3] px-4 py-2 text-sm text-[#29242A] focus:border-[#D96C8A] focus:outline-none focus:ring-2 focus:ring-[#D96C8A]/30"
        />
      </div>

      <div>
        <label
          htmlFor="dasbor-notes"
          className="block text-sm font-semibold text-[#29242A] mb-1"
        >
          Catatan Privat (Opsional, Terenkripsi AEAD AES-256-GCM)
        </label>
        <input
          id="dasbor-notes"
          name="encryptedNotes"
          type="text"
          maxLength={500}
          placeholder="Catatan investigasi singkat..."
          className="w-full rounded-xl border border-[#F1DDE3] px-4 py-2 text-sm text-[#29242A] focus:border-[#D96C8A] focus:outline-none focus:ring-2 focus:ring-[#D96C8A]/30"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-gradient-to-r from-[#C65373] to-[#D96C8A] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
      >
        {pending ? "Menganalisis & Menyimpan..." : "Simpan Analisis"}
      </button>
    </form>
  );
}
