import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronDown } from "lucide-react";
import { requireUser } from "@/lib/auth";
import type { Concurso, Disciplina, Evento, Topico } from "@/lib/tipos";
import { Barra, Cabecalho, dataLonga, Esqueleto, faltamTexto } from "@/components/ui";
import { AbrirAlvo, AdicionarTopico, Datas, ExcluirConcurso, PesoDisciplina, SiteOficial, TopicoLinha } from "./componentes";

export default function ConcursoPage({ params }: PageProps<"/concursos/[id]">) {
  return (
    <main className="tela tela-larga">
      <Suspense fallback={<><Cabecalho titulo={" "} voltar={{ href: "/concursos", rotulo: "Edital" }} /><Esqueleto linhas={6} /></>}>
        <Conteudo params={params} />
      </Suspense>
    </main>
  );
}

const diasAte = (hoje: string, d: string) =>
  Math.round((new Date(`${d}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000);

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();

  const { data: c } = await supabase.from("concursos").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const concurso = c as Concurso;

  const [{ data: ds }, { data: evs }, { data: prefs }] = await Promise.all([
    supabase.from("disciplinas").select("*").eq("concurso_id", id).order("ordem"),
    supabase.from("eventos").select("*").eq("concurso_id", id).order("data"),
    supabase.from("preferencias").select("timezone, hora_lembrete").maybeSingle(),
  ]);
  const disciplinas = (ds ?? []) as Disciplina[];
  const eventos = (evs ?? []) as Evento[];
  const ids = disciplinas.map((d) => d.id);
  const [{ data: ts }, { data: cs }] = await Promise.all([
    supabase.from("topicos").select("*").in("disciplina_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).order("ordem"),
    supabase.from("cards").select("topico_id"),
  ]);
  const topicos = (ts ?? []) as Topico[];
  const cardsPorTopico = new Map<string, number>();
  for (const x of cs ?? []) cardsPorTopico.set(x.topico_id, (cardsPorTopico.get(x.topico_id) ?? 0) + 1);

  const tz = prefs?.timezone ?? "America/Fortaleza";
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const estudados = topicos.filter((t) => t.status === "estudado").length;
  const pct = topicos.length ? Math.round((estudados / topicos.length) * 100) : 0;

  const dataProva = concurso.data_prova ?? eventos.find((e) => e.tipo === "prova")?.data ?? null;
  const proxima = eventos.find((e) => e.data >= hoje && e.tipo !== "prova") ?? null;

  return (
    <>
      <AbrirAlvo />
      <Cabecalho
        titulo={concurso.nome}
        subtitulo={[concurso.cargo, concurso.banca].filter(Boolean).join(", ") || undefined}
        voltar={{ href: "/concursos", rotulo: "Edital" }}
        acao={<ExcluirConcurso id={id} nome={concurso.nome} />}
      />

      {/* Resumo: as três coisas que importam, lado a lado */}
      <div className="grupo grid grid-cols-2 sm:grid-cols-3">
        <div className="border-r border-separador p-4 sm:p-5">
          <p className="text-[13.5px] text-texto-2">Prova</p>
          {dataProva ? (
            <>
              <p className="mt-1 text-[26px] leading-tight sm:text-[30px] font-black tracking-[-0.03em] text-primaria tabular-nums">
                {diasAte(hoje, dataProva) > 0 ? `${diasAte(hoje, dataProva)} dias` : faltamTexto(diasAte(hoje, dataProva))}
              </p>
              <p className="mt-0.5 text-[14px] text-texto-2">{dataLonga(dataProva)}</p>
            </>
          ) : (
            <p className="mt-1 text-[15px] text-texto-2">Sem data definida</p>
          )}
        </div>
        <div className="p-4 sm:border-r sm:border-separador sm:p-5">
          <p className="text-[13.5px] text-texto-2">Edital estudado</p>
          <p className="mt-1 text-[26px] leading-tight sm:text-[30px] font-black tracking-[-0.03em] text-primaria tabular-nums">{pct}%</p>
          <div className="mt-2.5 flex items-center gap-3">
            <div className="flex-1"><Barra valor={pct / 100} /></div>
            <span className="text-[13.5px] text-texto-2 tabular-nums">{estudados} de {topicos.length}</span>
          </div>
        </div>
        <div className="col-span-2 border-t border-separador p-4 sm:col-span-1 sm:border-t-0 sm:p-5">
          <p className="text-[13.5px] text-texto-2">Próxima data</p>
          {proxima ? (
            <>
              <p className="mt-1 text-[17px] leading-snug font-semibold">{proxima.titulo}</p>
              <p className="mt-0.5 text-[14px] text-texto-2">
                {dataLonga(proxima.data)}, {faltamTexto(diasAte(hoje, proxima.data))}
              </p>
            </>
          ) : (
            <p className="mt-1 text-[15px] text-texto-2">Nenhuma pela frente</p>
          )}
        </div>
      </div>

      <SiteOficial concursoId={id} link={concurso.link} />

      <div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Conteúdo do edital */}
        <section aria-labelledby="titulo-conteudo">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="titulo-conteudo" className="text-[19px] font-extrabold tracking-[-0.015em] text-primaria">Conteúdo</h2>
            <span className="text-[14px] text-texto-2">
              {disciplinas.length} {disciplinas.length === 1 ? "disciplina" : "disciplinas"}, {topicos.length} tópicos
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {disciplinas.map((d) => {
              const lista = topicos.filter((t) => t.disciplina_id === d.id);
              const feitos = lista.filter((t) => t.status === "estudado").length;
              const completo = lista.length > 0 && feitos === lista.length;
              return (
                <details key={d.id} id={`d-${d.id}`} className="disciplina grupo scroll-mt-6">
                  <summary className="flex cursor-pointer items-center gap-4 px-5 py-4">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] leading-snug font-semibold">{d.nome}</span>
                      <span className="mt-0.5 block text-[13.5px] text-texto-2 tabular-nums">
                        {feitos} de {lista.length} estudados
                        {Number(d.peso) !== 1 && `, peso ${String(d.peso).replace(".", ",")}`}
                      </span>
                    </span>
                    <span className="hidden w-28 sm:block">
                      <Barra valor={lista.length ? feitos / lista.length : 0} cor={completo ? "var(--verde)" : undefined} />
                    </span>
                    <ChevronDown size={19} className="seta shrink-0 text-texto-3 transition-transform" aria-hidden />
                  </summary>
                  <div className="border-t border-separador">
                    {lista.map((t) => (
                      <TopicoLinha key={t.id} topico={t} cards={cardsPorTopico.get(t.id) ?? 0} />
                    ))}
                    <AdicionarTopico disciplinaId={d.id} />
                    <div className="border-t border-separador bg-superficie-2 px-5 py-2.5">
                      <PesoDisciplina disciplinaId={d.id} peso={Number(d.peso)} />
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        </section>

        {/* Cronograma: no computador ocupa a mesma altura da coluna do conteúdo (mínimo 460px)
            e rola por dentro, para as duas colunas terminarem juntas. */}
        <aside id="datas" aria-labelledby="titulo-datas" className="scroll-mt-6 xl:relative xl:min-h-[460px] xl:self-stretch">
          <div className="xl:absolute xl:inset-0 xl:flex xl:flex-col">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 id="titulo-datas" className="text-[19px] font-extrabold tracking-[-0.015em] text-primaria">Cronograma</h2>
            </div>
            <Datas concursoId={id} site={concurso.link} eventos={eventos} hoje={hoje} horaLembrete={prefs?.hora_lembrete ?? 19} />
          </div>
        </aside>
      </div>
    </>
  );
}
