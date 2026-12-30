"use client";

import { keluar } from "@/app/(auth)/actions";

export default function TombolKeluar() {
  return (
    <form action={keluar}>
      <button
        type="submit"
        className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#A64463] bg-[#F8E5EB] hover:bg-rose-100 border border-[#F1DDE3] transition-colors cursor-pointer"
      >
        Keluar
      </button>
    </form>
  );
}
