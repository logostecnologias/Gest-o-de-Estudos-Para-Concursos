import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import type { Preferencias } from "@/lib/tipos";
import { Cabecalho, Esqueleto } from "@/components/ui";
import { BotaoSair, FormPreferencias, Notificacoes } from "./componentes";

export const metadata = { title: "Ajustes" };

export default function ConfigPage() {
  return (
    <main className="tela">
      <Cabecalho titulo="Ajustes" />
      <Suspense fallback={<Esqueleto />}>
        <Conteudo />
      </Suspense>
    </main>
  );
}

async function Conteudo() {
  const { supabase } = await requireUser();
  const [{ data: prefs }, { data: auth }] = await Promise.all([
    supabase.from("preferencias").select("*").maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const p: Omit<Preferencias, "user_id" | "ultimo_lembrete"> = {
    timezone: prefs?.timezone ?? "America/Fortaleza",
    hora_lembrete: prefs?.hora_lembrete ?? 19,
    notificacoes_ativas: prefs?.notificacoes_ativas ?? true,
    novos_por_dia: prefs?.novos_por_dia ?? 20,
  };

  return (
    <>
      <h2 className="secao mt-0!">Notificações</h2>
      <Notificacoes vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} />

      <h2 className="secao">Rotina de estudo</h2>
      <FormPreferencias inicial={p} />

      <h2 className="secao">Conta</h2>
      <div className="grupo">
        <div className="linha">
          <span className="flex-1 truncate text-texto-2">{auth.user?.email}</span>
        </div>
        <BotaoSair />
      </div>
    </>
  );
}
