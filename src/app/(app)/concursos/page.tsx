import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { requireUser } from "@/lib/auth";
import type { Concurso } from "@/lib/tipos";
import { Cabecalho, dataCurta, Esqueleto, LinhaLink, Vazio } from "@/components/ui";

export const metadata = { title: "Edital" };

export default function ConcursosPage() {
  return (
    <main className="tela">
      <Cabecalho
        titulo="Edital"
        acao={
          <Link href="/concursos/novo" className="btn btn-cinza btn-pequeno">
            <Plus size={17} aria-hidden /> Novo edital
          </Link>
        }
      />
      <Suspense fallback={<Esqueleto />}>
        <Lista />
      </Suspense>
    </main>
  );
}

async function Lista() {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("concursos").select("*").order("created_at", { ascending: false });
  const concursos = (data ?? []) as Concurso[];

  if (!concursos.length) {
    return (
      <Vazio
        titulo="Nenhum edital ainda"
        texto="Envie o PDF do edital do seu concurso. A IA separa as disciplinas, os tópicos e as datas."
        acao={<Link href="/concursos/novo" className="btn btn-primario">Adicionar edital</Link>}
      />
    );
  }

  return (
    <div className="grupo">
      {concursos.map((c) => (
        <LinhaLink key={c.id} href={`/concursos/${c.id}`} detalhe={c.data_prova ? dataCurta(c.data_prova) : undefined}>
          <span className="block font-medium">{c.nome}</span>
          {(c.cargo || c.banca) && (
            <span className="block truncate text-[13px] text-texto-2">
              {[c.cargo, c.banca].filter(Boolean).join(", ")}
            </span>
          )}
        </LinhaLink>
      ))}
    </div>
  );
}
