"use client";

import { useActionState } from "react";
import { daftar, type StatusFormAuth } from "../actions";

const initialState: StatusFormAuth = {};

export default function FormDaftar() {
  const [state, formAction, pending] = useActionState(daftar, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {state.galat && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
        >
          {state.galat}
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="block text-sm font-semibold text-[#29242A] mb-1.5"
        >
          Nama Lengkap
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={100}
          autoComplete="name"
          placeholder="Nama Anda"
          className="w-full rounded-xl border border-[#F1DDE3] bg-white px-4 py-2.5 text-sm text-[#29242A] focus:border-[#D96C8A] focus:outline-none focus:ring-2 focus:ring-[#D96C8A]/30"
        />
      </div>

      <div>
        <label
          htmlFor="email"
          className="block text-sm font-semibold text-[#29242A] mb-1.5"
        >
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="nama@contoh.test"
          className="w-full rounded-xl border border-[#F1DDE3] bg-white px-4 py-2.5 text-sm text-[#29242A] focus:border-[#D96C8A] focus:outline-none focus:ring-2 focus:ring-[#D96C8A]/30"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-semibold text-[#29242A] mb-1.5"
        >
          Kata Sandi
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          placeholder="Minimal 8 karakter"
          className="w-full rounded-xl border border-[#F1DDE3] bg-white px-4 py-2.5 text-sm text-[#29242A] focus:border-[#D96C8A] focus:outline-none focus:ring-2 focus:ring-[#D96C8A]/30"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-gradient-to-r from-[#C65373] to-[#D96C8A] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
      >
        {pending ? "Mendaftarkan..." : "Daftar"}
      </button>
    </form>
  );
}
