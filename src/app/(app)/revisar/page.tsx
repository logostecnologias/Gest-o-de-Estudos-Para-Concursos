import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { diaLocal } from "@/lib/plano";
import type { CardRow } from "@/lib/tipos";
import { Cabecalho, Esqueleto, Vazio } from "@/components/ui";
import { Sessao, type CardSessao } from "./sessao";

export const metadata = { title: "Revisar" };

export default function RevisarPage() {
  return (
    <main className="tela">
      <Suspense fallback={<><Cabecalho titulo="Revisar" /><Esqueleto linhas={1} /></>}>
        <Conteudo />
      </Suspense>
    </main>
  );
}

type CardComTopico = CardRow & { topicos: { nome: string; disciplinas: { nome: string } } };

function embaralhar<T>(xs: T[]) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function Conteudo() {
  const { supabase } = await requireUser();
  const agora = new Date();
  const select = "*, topicos!inner(nome, disciplinas!inner(nome))";

  const { data: prefs } = await supabase.from("preferencias").select("timezone, novos_por_dia").maybeSingle();
  const tz = prefs?.timezone ?? "America/Fortaleza";
  const inicioJanela = new Date(agora.getTime() - 36 * 3_600_000).toISOString();

  const [{ data: vencidos }, { data: logsHoje }] = await Promise.all([
    supabase.from("cards").select(select).gt("state", 0).lte("due", agora.toISOString()).order("due").limit(300),
    supabase.from("review_logs").select("review, state").eq("state", 0).gte("review", inicioJanela),
  ]);
  const hoje = diaLocal(agora, tz);
  const novosFeitos = (logsHoje ?? []).filter((l) => diaLocal(l.review, tz) === hoje).length;
  const limiteNovos = Math.max(0, (prefs?.novos_por_dia ?? 20) - novosFeitos);

  const { data: novos } = limiteNovos
    ? await supabase.from("cards").select(select).eq("state", 0).order("created_at").limit(limiteNovos)
    : { data: [] };

  // Intercalação: revisões e cards novos de disciplinas diferentes, misturados.
  const fila: CardSessao[] = embaralhar([...(vencidos ?? []), ...(novos ?? [])] as CardComTopico[]).map((c) => ({
    id: c.id,
    tipo: c.tipo,
    frente: c.frente,
    verso: c.verso,
    topico: c.topicos.nome,
    disciplina: c.topicos.disciplinas.nome,
    estado: {
      due: c.due,
      stability: c.stability,
      difficulty: c.difficulty,
      elapsed_days: c.elapsed_days,
      scheduled_days: c.scheduled_days,
      learning_steps: c.learning_steps,
      reps: c.reps,
      lapses: c.lapses,
      state: c.state,
      last_review: c.last_review,
    },
  }));

  if (!fila.length) {
    const { data: proximo } = await supabase.from("cards").select("due").order("due").limit(1);
    const quando = proximo?.[0]?.due
      ? new Intl.DateTimeFormat("pt-BR", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(proximo[0].due))
      : null;
    return (
      <>
        <Cabecalho titulo="Revisar" />
        <Vazio
          titulo="Tudo revisado"
          texto={
            quando
              ? `Nenhum card vence agora. O próximo volta ${quando}.`
              : "Você ainda não tem cards. Abra um tópico do edital e gere cards com IA."
          }
          acao={<Link href="/" className="btn btn-cinza">Voltar para Hoje</Link>}
        />
      </>
    );
  }

  return <Sessao cardsIniciais={fila} />;
}
