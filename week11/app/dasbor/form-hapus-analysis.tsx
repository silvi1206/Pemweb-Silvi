"use client";

import { useActionState } from "react";
import { hapusAnalysis, type StatusAksiDasbor } from "./actions";

const initialState: StatusAksiDasbor = {};

export default function FormHapusAnalysis({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState(hapusAnalysis, initialState);

  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {state.pesan && !state.sukses && (
        <span role="alert" className="text-[11px] font-medium text-rose-700">
          {state.pesan}
        </span>
      )}
    </form>
  );
}
