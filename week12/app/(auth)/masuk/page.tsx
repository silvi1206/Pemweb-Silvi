import Link from "next/link";
import FormMasuk from "./form-masuk";

export default function HalamanMasuk() {
  return (
    <main className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#F1DDE3] bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-black tracking-tight text-[#29242A]">
            Masuk ke Cyber<span className="text-[#D96C8A]">Shield</span>
          </h1>
          <p className="mt-1 text-sm text-[#766B70]">
            Kelola riwayat analisis URL pribadi Anda melalui dasbor terproteksi.
          </p>
        </div>

        <FormMasuk />

        <p className="mt-6 text-center text-sm text-[#766B70]">
          Belum memiliki akun?{" "}
          <Link
            href="/daftar"
            className="font-semibold text-[#C65373] hover:underline"
          >
            Daftar sekarang
          </Link>
        </p>
      </div>
    </main>
  );
}
