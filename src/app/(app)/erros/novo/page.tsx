import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { Cabecalho, Esqueleto, Vazio } from "@/components/ui";
import { FormErro, type GrupoTopicos } from "./form-erro";

export const metadata = { title: "Registrar erro" };
export const maxDuration = 60;

export default function NovoErroPage({ searchParams }: PageProps<"/erros/novo">) {
  return (
    <main className="tela">
      <Cabecalho
        titulo="Errei uma questão"
        subtitulo="Conte o que aconteceu. O EstudAÍ cria cards sobre o ponto exato que você errou."
      />
      <Suspense fallback={<Esqueleto />}>
        <Conteudo searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type Linha = { id: string; nome: string; ordem: number; disciplinas: { nome: string; ordem: number; concursos: { nome: string; ativo: boolean } } };

async function Conteudo({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("topicos")
    .select("id, nome, ordem, disciplinas!inner(nome, ordem, concursos!inner(nome, ativo))")
    .eq("disciplinas.concursos.ativo", true);
  const linhas = (data ?? []) as unknown as Linha[];

  if (!linhas.length) {
    return (
      <Vazio
        titulo="Primeiro, o edital"
        texto="Os erros ficam ligados a um tópico do edital. Adicione o edital do seu concurso para começar."
        acao={<Link href="/concursos/novo" className="btn btn-primario">Adicionar edital</Link>}
      />
    );
  }

  const grupos = new Map<string, GrupoTopicos>();
  for (const l of linhas.sort((a, b) => a.disciplinas.ordem - b.disciplinas.ordem || a.ordem - b.ordem)) {
    const chave = `${l.disciplinas.concursos.nome} / ${l.disciplinas.nome}`;
    const g = grupos.get(chave) ?? { disciplina: l.disciplinas.nome, topicos: [] };
    g.topicos.push({ id: l.id, nome: l.nome });
    grupos.set(chave, g);
  }
  const topicoInicial = typeof sp.topico === "string" ? sp.topico : "";

  return <FormErro grupos={[...grupos.values()]} topicoInicial={topicoInicial} />;
}
