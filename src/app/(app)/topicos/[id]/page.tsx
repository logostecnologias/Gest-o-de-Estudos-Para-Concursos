import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CircleX } from "lucide-react";
import { requireUser } from "@/lib/auth";
import type { CardRow, Erro, Topico } from "@/lib/tipos";
import { MOTIVOS_ERRO } from "@/lib/tipos";
import { Cabecalho, Esqueleto } from "@/components/ui";
import { BotaoEstudado, CardItem, GerarCards, NovoCard } from "./componentes";

export const maxDuration = 60;

export default function TopicoPage({ params }: PageProps<"/topicos/[id]">) {
  return (
    <main className="tela">
      <Suspense fallback={<><Cabecalho titulo={" "} voltar={{ href: "/concursos", rotulo: "Edital" }} /><Esqueleto /></>}>
        <Conteudo params={params} />
      </Suspense>
    </main>
  );
}

type TopicoComPais = Topico & { disciplinas: { nome: string; concurso_id: string } };

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();

  const { data } = await supabase
    .from("topicos")
    .select("*, disciplinas!inner(nome, concurso_id)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const topico = data as unknown as TopicoComPais;

  const [{ data: cs }, { data: es }] = await Promise.all([
    supabase.from("cards").select("*").eq("topico_id", id).order("created_at"),
    supabase.from("erros").select("*").eq("topico_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  const cards = (cs ?? []) as CardRow[];
  const erros = (es ?? []) as Erro[];
  const motivo = new Map(MOTIVOS_ERRO.map((m) => [m.valor, m.rotulo]));

  return (
    <>
      <Cabecalho
        titulo={<span className="text-[28px] leading-tight">{topico.nome}</span>}
        subtitulo={topico.disciplinas.nome}
        voltar={{ href: `/concursos/${topico.disciplinas.concurso_id}#d-${topico.disciplina_id}`, rotulo: "Edital" }}
      />

      <BotaoEstudado topicoId={id} estudado={topico.status === "estudado"} />

      <h2 className="secao">Como estudar</h2>
      <ol className="grupo">
        {[
          "Leia o material do tópico (lei seca, PDF do curso, resumo).",
          "Feche o material e explique o assunto em voz alta, com suas palavras. O que travar, você ainda não sabe.",
          "Gere cards abaixo e revise todo dia na aba Revisar.",
          "Resolva questões da banca. Errou? Registre o erro: ele vira revisão.",
        ].map((t, i) => (
          <li key={i} className="linha items-start py-3!">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-preenchimento text-[13px] font-semibold tabular-nums">
              {i + 1}
            </span>
            <span className="text-[15px] leading-snug">{t}</span>
          </li>
        ))}
      </ol>

      <h2 className="secao">Gerar cards com IA</h2>
      <GerarCards topicoId={id} />

      <div className="secao flex items-baseline justify-between">
        <h2>Cards</h2>
        <span className="text-[15px] font-normal text-texto-2">{cards.length}</span>
      </div>
      <div className="grupo">
        {cards.map((c) => (
          <CardItem key={c.id} card={c} />
        ))}
        <NovoCard topicoId={id} />
      </div>

      <div className="secao flex items-baseline justify-between">
        <h2>Erros em questões</h2>
        <Link href={`/erros/novo?topico=${id}`} className="btn btn-cinza btn-pequeno text-[15px]!">
          <CircleX size={16} aria-hidden /> Registrar erro
        </Link>
      </div>
      {erros.length ? (
        <div className="grupo">
          {erros.map((e) => (
            <div key={e.id} className="linha flex-col items-stretch! gap-1!">
              <span className="text-[13px] text-texto-2">
                {[e.fonte, e.motivo && motivo.get(e.motivo), new Date(e.created_at).toLocaleDateString("pt-BR")]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              <span className="line-clamp-3 text-[15px]">{e.enunciado || e.observacao || "Erro sem enunciado"}</span>
              {e.resposta_correta && (
                <span className="text-[15px] text-verde">Correta: {e.resposta_correta}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="rodape-secao pt-0!">Nenhum erro registrado neste tópico.</p>
      )}
    </>
  );
}
