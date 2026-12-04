import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="papel entrar w-full max-w-100 rounded-[26px] border border-borda p-7 shadow-[var(--sombra-folha)] sm:p-9">
        <Logo tamanho={52} className="mb-5" />
        <p className="mao mb-1 text-[21px] leading-none text-texto-2">bem-vindo!</p>
        <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-primaria">Seu edital vira um plano</h1>
        <p className="mt-2 mb-7 text-[14.5px] leading-relaxed text-texto-2">
          Revisão espaçada, erros que voltam como revisão e um lembrete por dia.
        </p>
        <FormLogin />
      </div>
    </main>
  );
}
