import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { enviarPush, type Inscricao, type Notificacao } from "@/lib/push";
import { diaLocal, diasEntre, horaLocal } from "@/lib/plano";
import { textoAviso } from "@/lib/eventos";
import { normalizarLink } from "@/lib/links";

/**
 * Chamado de hora em hora (pg_cron do Supabase — veja docs/SETUP.md).
 * No horário escolhido por cada estudante envia:
 *  1. avisos das datas do edital (N dias antes / no dia), sem repetir;
 *  2. um lembrete de estudo por dia.
 */
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }

  const db = createAdminClient();
  const agora = new Date();
  const { data: prefs, error } = await db
    .from("preferencias")
    .select("user_id, timezone, hora_lembrete, ultimo_lembrete")
    .eq("notificacoes_ativas", true);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });

  let enviados = 0;
  for (const p of prefs ?? []) {
    if (horaLocal(agora, p.timezone) !== p.hora_lembrete) continue;
    const hoje = diaLocal(agora, p.timezone);

    const { data: subs } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", p.user_id);
    if (!subs?.length) continue;

    let ativas: Inscricao[] = subs;
    const enviar = async (n: Notificacao) => {
      const r = await enviarPush(ativas, n);
      if (r.expiradas.length) {
        await db.from("push_subscriptions").delete().in("id", r.expiradas);
        ativas = ativas.filter((s) => !r.expiradas.includes(s.id));
      }
      enviados += r.enviadas;
    };

    await avisarEventos(db, p.user_id, hoje, enviar);

    if (p.ultimo_lembrete !== hoje && ativas.length) {
      await enviar(await lembreteDeEstudo(db, p.user_id, p.timezone, hoje, agora));
      await db.from("preferencias").update({ ultimo_lembrete: hoje }).eq("user_id", p.user_id);
    }
  }

  return NextResponse.json({ ok: true, enviados });
}

async function avisarEventos(
  db: SupabaseClient,
  userId: string,
  hoje: string,
  enviar: (n: Notificacao) => Promise<void>,
) {
  // Só datas de hoje até 1 ano à frente.
  const { data: eventos } = await db
    .from("eventos")
    .select("id, concurso_id, titulo, data, lembrar_dias, avisos_enviados, link, concursos(link)")
    .eq("user_id", userId)
    .gte("data", hoje)
    .order("data");

  for (const ev of eventos ?? []) {
    const faltam = diasEntre(hoje, ev.data);
    const lembrar: number[] = ev.lembrar_dias ?? [];
    const enviados: number[] = ev.avisos_enviados ?? [];
    // Avisa a maior antecedência já alcançada que ainda não foi enviada
    // (se o cron falhar num dia, o aviso sai no dia seguinte em vez de se perder).
    const pendentes = lembrar.filter((d) => d >= faltam && !enviados.includes(d));
    if (!pendentes.length) continue;

    await enviar({
      title: faltam === 0 ? "É hoje" : "Data do edital chegando",
      body: textoAviso(ev.titulo, faltam),
      url: `/concursos/${ev.concurso_id}#datas`,
      tag: `evento-${ev.id}`,
      site: siteDoEvento(ev),
    });
    await db
      .from("eventos")
      .update({ avisos_enviados: [...enviados, ...pendentes] })
      .eq("id", ev.id);
  }
}

/** Link da etapa, ou o site do concurso; só se passar na validação. */
function siteDoEvento(ev: { link?: string | null; concursos?: unknown }) {
  const c = ev.concursos as { link?: string | null } | { link?: string | null }[] | null | undefined;
  const doConcurso = Array.isArray(c) ? c[0]?.link : c?.link;
  return normalizarLink(ev.link) ?? normalizarLink(doConcurso) ?? undefined;
}

async function lembreteDeEstudo(
  db: SupabaseClient,
  userId: string,
  tz: string,
  hoje: string,
  agora: Date,
): Promise<Notificacao> {
  const [{ count: vencidas }, { data: ultima }] = await Promise.all([
    db
      .from("cards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .lte("due", agora.toISOString()),
    db.from("review_logs").select("review").eq("user_id", userId).order("review", { ascending: false }).limit(1),
  ]);

  const diasParado = ultima?.[0] ? diasEntre(diaLocal(ultima[0].review, tz), hoje) : null;
  if (diasParado !== null && diasParado >= 3) {
    return {
      title: "Bora retomar?",
      body: `Faz ${diasParado} dias sem revisar. ${vencidas ? `${vencidas} cards esperando. ` : ""}10 minutos já ajudam.`,
      url: "/revisar",
      tag: "lembrete",
    };
  }
  if (vencidas) {
    return {
      title: "Hora de revisar",
      body: `Você tem ${vencidas} ${vencidas === 1 ? "card" : "cards"} para revisar hoje.`,
      url: "/revisar",
      tag: "lembrete",
    };
  }
  return {
    title: "Seu horário de estudo chegou",
    body: "Revisões em dia. Que tal avançar um tópico novo do edital?",
    url: "/",
    tag: "lembrete",
  };
}
