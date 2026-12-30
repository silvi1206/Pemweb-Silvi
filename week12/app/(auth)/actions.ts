"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { z } from "zod";
import { auth } from "@/lib/auth";

export interface StatusFormAuth {
  galat?: string;
}

const SkemaDaftar = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama minimal 2 karakter.")
    .max(100, "Nama maksimal 100 karakter."),
  email: z.string().trim().email("Format email tidak valid.").toLowerCase(),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

const SkemaMasuk = SkemaDaftar.pick({
  email: true,
  password: true,
});

export async function daftar(
  _prevState: StatusFormAuth,
  formData: FormData
): Promise<StatusFormAuth> {
  const hasil = SkemaDaftar.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!hasil.success) {
    return {
      galat:
        hasil.error.issues[0]?.message ??
        "Data pendaftaran tidak valid. Periksa kembali isian Anda.",
    };
  }

  try {
    await auth.api.signUpEmail({
      body: {
        name: hasil.data.name,
        email: hasil.data.email,
        password: hasil.data.password,
      },
      headers: await headers(),
    });
  } catch (err) {
    if (isAPIError(err)) {
      return {
        galat:
          err.status === "UNPROCESSABLE_ENTITY" || err.statusCode === 422
            ? "Email sudah terdaftar atau data tidak dapat diproses."
            : "Pendaftaran gagal. Silakan coba lagi.",
      };
    }
    return {
      galat: "Terjadi kesalahan pada server saat pendaftaran.",
    };
  }

  redirect("/dasbor");
}

export async function masuk(
  _prevState: StatusFormAuth,
  formData: FormData
): Promise<StatusFormAuth> {
  const hasil = SkemaMasuk.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!hasil.success) {
    return {
      galat: "Email atau kata sandi salah.",
    };
  }

  try {
    await auth.api.signInEmail({
      body: {
        email: hasil.data.email,
        password: hasil.data.password,
      },
      headers: await headers(),
    });
  } catch (err) {
    if (isAPIError(err)) {
      return {
        galat: "Email atau kata sandi salah.",
      };
    }
    return {
      galat: "Terjadi kesalahan pada server saat masuk.",
    };
  }

  redirect("/dasbor");
}

export async function keluar(): Promise<void> {
  try {
    await auth.api.signOut({
      headers: await headers(),
    });
  } catch {
    // Tetap alihkan ke halaman masuk walaupun sesi sudah kedaluwarsa/hilang
  }

  redirect("/masuk");
}
