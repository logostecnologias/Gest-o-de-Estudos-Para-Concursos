import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Check } from "lucide-react";
import { requireUser } from "@/lib/auth";
import {
  diaLocal,
  diasEntre,
  horaLocal,
  pontosFracos,
  projecao,
  proximoTopico,
  recorde,
  sequencia,
  somarDias,
} from "@/lib/plano";
import { tituloHoje } from "@/lib/saudacao";
import type { Concurso, Disciplina, Evento, Topico } from "@/lib/tipos";
import { Barra, dataCurta, Esqueleto, Vazio } from "@/components/ui";

export default function HojePage() {
  return (
    <main className="tela tela-larga">
      <Suspense
        fallback={
          <>
            <TituloHoje />
            <Esqueleto />
          </>
        }
      >
        <Hoje />
      </Suspense>
    </main>
  );
}

function TituloHoje({ data, titulo, sugestao }: { data?: string; titulo?: string; sugestao?: ReactNode }) {
  return (
    <header className="mb-6 lg:mb-7">
      <p className="mao text-[19px] leading-none text-texto-2 lg:text-[21px]">{data ?? " "}</p>
      <h1 className="titulo-grande mt-1.5 text-balance">{titulo ?? "Hoje"}</h1>
      {sugestao && (
        <p
          className="mt-3.5 inline-flex max-w-full items-center gap-3 rounded-[20px] bg-[#fff4c2] py-2 pr-4 pl-2 sm:rounded-full sm:pr-5"
          title="Sugestão da IA"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sol shadow-[inset_0_-3px_0_var(--sol-escuro)]" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path
                d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"
                fill="#fff"
                stroke="#b8880f"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="sr-only">Sugestão: </span>
          <span className="mao min-w-0 [font-size-adjust:0.47] text-[21px] leading-snug text-[#4a3a05] lg:text-[22px]">{sugestao}</span>
        </p>
      )}
    </header>
  );
}

type Tarefa = {
  chave: string;
  titulo: string;
  detalhe: string;
  minutos?: number;
  feita: boolean;
  acao?: { href: string; rotulo: string };
};

async function Hoje() {
  const { supabase } = await requireUser();
  const agora = new Date();
  const desde30 = new Date(agora.getTime() - 30 * 86_400_000).toISOString();

  const [{ data: prefs }, { data: concursos }] = await Promise.all([
    supabase.from("preferencias").select("timezone, novos_por_dia").maybeSingle(),
    supabase.from("concursos").select("*").eq("ativo", true).order("created_at", { ascending: false }),
  ]);
  const tz = prefs?.timezone ?? "America/Fortaleza";
  const hoje = diaLocal(agora, tz);
  const dataTexto = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(agora);
  const hora = horaLocal(agora, tz);
  const diaSemana = new Date(`${hoje}T12:00:00Z`).getUTCDay();

  const concurso = (concursos?.[0] ?? null) as Concurso | null;
  if (!concurso) {
    return (
      <>
        <TituloHoje
          data={dataTexto}
          titulo={tituloHoje({ hoje, hora, diaSemana, diasSemEstudar: null, seq: 0, melhor: 0, estudouHoje: false, diasProva: null, semTarefas: true, cumprida: false, comecou: false })}
        />
        <Vazio
          titulo="Comece pelo edital"
          texto="Envie o PDF do edital. O EstudAÍ monta as disciplinas, os tópicos e as datas importantes para você."
          acao={
            <Link href="/concursos/novo" className="btn btn-primario">
              Adicionar edital
            </Link>
          }
        />
      </>
    );
  }

  const { data: discs } = await supabase.from("disciplinas").select("*").eq("concurso_id", concurso.id).order("ordem");
  const disciplinas = (discs ?? []) as Disciplina[];
  const ids = disciplinas.map((d) => d.id);

  const [{ data: tps }, { count: vencidas }, { count: novosDisponiveis }, { data: logs }, { data: erros }, { data: evs }] =
    await Promise.all([
      supabase.from("topicos").select("*").in("disciplina_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
      supabase.from("cards").select("id", { count: "exact", head: true }).lte("due", agora.toISOString()).gt("state", 0),
      supabase.from("cards").select("id", { count: "exact", head: true }).eq("state", 0),
      supabase.from("review_logs").select("topico_id, rating, state, review").gte("review", desde30),
      supabase.from("erros").select("topico_id, created_at").gte("created_at", desde30),
      supabase.from("eventos").select("*").eq("concurso_id", concurso.id).gte("data", hoje).order("data").limit(4),
    ]);
  const topicos = (tps ?? []) as Topico[];
  const revisoes = logs ?? [];
  const proximoEvento = ((evs ?? []) as Evento[]).find((e) => e.tipo !== "prova") ?? null;

  // Cards novos liberados hoje (limite diário para não acumular revisões no futuro)
  const novosHoje = revisoes.filter((r) => r.state === 0 && diaLocal(r.review, tz) === hoje).length;
  const novos = Math.max(0, Math.min(novosDisponiveis ?? 0, (prefs?.novos_por_dia ?? 20) - novosHoje));
  const paraRevisar = (vencidas ?? 0) + novos;
  const feitasHoje = revisoes.filter((r) => diaLocal(r.review, tz) === hoje).length;

  const dias = new Set<string>([
    ...revisoes.map((r) => diaLocal(r.review, tz)),
    ...(erros ?? []).map((e) => diaLocal(e.created_at, tz)),
    ...topicos.filter((t) => t.estudado_em).map((t) => diaLocal(t.estudado_em!, tz)),
  ]);
  const seq = sequencia(dias, hoje);
  const melhor = Math.max(seq, recorde(dias));
  const estudouHoje = dias.has(hoje);

  const proximo = proximoTopico(disciplinas, topicos);
  const estudados = topicos.filter((t) => t.status === "estudado");
  const estudadosHoje = estudados.filter((t) => t.estudado_em && diaLocal(t.estudado_em, tz) === hoje);
  const limite14 = agora.getTime() - 14 * 86_400_000;
  const proj = projecao({
    totalTopicos: topicos.length,
    estudados: estudados.length,
    estudadosUltimos14: estudados.filter((t) => t.estudado_em && new Date(t.estudado_em).getTime() >= limite14).length,
    hoje,
    dataProva: concurso.data_prova,
  });

  const topicoPorId = new Map(topicos.map((t) => [t.id, t]));
  const fracos = pontosFracos(erros ?? [], revisoes).filter((f) => topicoPorId.has(f.topico_id));
  const acertos = revisoes.length ? revisoes.filter((r) => r.rating > 1).length / revisoes.length : null;

  // ---------- Missão de hoje ----------
  const tarefas: Tarefa[] = [];
  if (paraRevisar > 0) {
    tarefas.push({
      chave: "revisar",
      titulo: `Revisar ${paraRevisar} ${paraRevisar === 1 ? "card" : "cards"}`,
      detalhe: feitasHoje > 0 ? `${feitasHoje} já ${feitasHoje === 1 ? "foi" : "foram"} hoje` : "A revisão de hoje, antes que acumule",
      minutos: Math.max(2, Math.round(paraRevisar * 0.8)),
      feita: false,
      acao: { href: "/revisar", rotulo: "Começar revisão" },
    });
  } else if (feitasHoje > 0) {
    tarefas.push({
      chave: "revisar",
      titulo: "Revisar os cards do dia",
      detalhe: `${feitasHoje} ${feitasHoje === 1 ? "revisão feita" : "revisões feitas"} hoje`,
      feita: true,
    });
  }
  if (estudadosHoje.length > 0) {
    tarefas.push({
      chave: "estudar",
      titulo: "Estudar um tópico novo",
      detalhe: `Você estudou ${estudadosHoje[estudadosHoje.length - 1].nome}`,
      feita: true,
    });
  } else if (proximo) {
    tarefas.push({
      chave: "estudar",
      titulo: `Estudar ${proximo.topico.nome}`,
      detalhe: `${proximo.disciplina.nome}, tópico novo`,
      minutos: 35,
      feita: false,
      acao: { href: `/topicos/${proximo.topico.id}`, rotulo: "Abrir tópico" },
    });
  }
  const feitas = tarefas.filter((t) => t.feita).length;
  const pendentes = tarefas.filter((t) => !t.feita);
  const minutosFaltando = pendentes.reduce((s, t) => s + (t.minutos ?? 0), 0);
  const indiceAgora = tarefas.findIndex((t) => !t.feita);

  const ultimoDia = [...dias].filter((d) => d < hoje).sort().pop();
  const titulo = tituloHoje({
    hoje,
    hora,
    diaSemana,
    diasSemEstudar: ultimoDia ? diasEntre(ultimoDia, hoje) : null,
    seq,
    melhor,
    estudouHoje,
    diasProva: proj.diasParaProva,
    semTarefas: false,
    cumprida: tarefas.length > 0 && !pendentes.length,
    comecou: feitas > 0,
  });

  // ---------- Sugestão: a única frase corrida da tela ----------
  const revisarPendente = paraRevisar > 0;
  const estudarPendente = !estudadosHoje.length && proximo;
  const porquePeso =
    estudarPendente && proximo.disciplina.peso >= 2 ? `: peso ${proximo.disciplina.peso} e você ainda não viu` : "";
  const fracoPrincipal = fracos[0] ? topicoPorId.get(fracos[0].topico_id)! : null;
  // Cada parte da sugestão leva direto para onde se faz aquilo
  const linkMao =
    "rounded-sm underline decoration-[#d9b13a] decoration-2 underline-offset-[5px] hover:decoration-[#b8880f] hover:text-[#2e2403]";
  const linkTopico =
    "rounded-sm font-sans [font-size-adjust:none] text-[17px] font-bold tracking-[-0.01em] text-primaria underline decoration-primaria/30 decoration-2 underline-offset-[5px] hover:decoration-primaria lg:text-[18px]";
  const revisarLink = (
    <Link href="/revisar" className={linkMao}>
      revise {paraRevisar === 1 ? "o card" : `os ${paraRevisar} cards`}
    </Link>
  );
  const sugestao: ReactNode =
    revisarPendente && estudarPendente ? (
      <>
        {revisarLink} antes que acumulem, depois estude{" "}
        <Link href={`/topicos/${proximo.topico.id}`} className={linkTopico}>
          {proximo.topico.nome}
        </Link>
        {porquePeso}
      </>
    ) : revisarPendente ? (
      <>
        {revisarLink} antes que acumulem
        {estudadosHoje.length ? ". o tópico de hoje já foi" : ""}
      </>
    ) : estudarPendente ? (
      <>
        {feitasHoje > 0 ? "revisão em dia. agora estude " : "estude "}
        <Link href={`/topicos/${proximo.topico.id}`} className={linkTopico}>
          {proximo.topico.nome}
        </Link>
        {porquePeso || `, de ${proximo.disciplina.nome}`}
      </>
    ) : tarefas.length ? (
      fracoPrincipal ? (
        <>
          missão cumprida. se sobrar fôlego, volte em{" "}
          <Link href={`/topicos/${fracoPrincipal.id}`} className={linkTopico}>
            {fracoPrincipal.nome}
          </Link>
        </>
      ) : (
        "missão cumprida. amanhã tem mais"
      )
    ) : topicos.length ? (
      <>
        edital completo e nada para revisar. bom momento para fazer questões e{" "}
        <Link href="/erros/novo" className={linkMao}>
          registrar o que errar
        </Link>
      </>
    ) : (
      <>
        <Link href={`/concursos/${concurso.id}`} className={linkMao}>
          adicione os tópicos do edital
        </Link>{" "}
        para o EstudAÍ montar suas missões
      </>
    );

  const restaMissao = !tarefas.length
    ? null
    : !pendentes.length
      ? "dia fechado"
      : minutosFaltando
        ? `faltam ~${minutosFaltando} min`
        : null;
  const dicaMissao = pendentes.length && !estudouHoje ? `Fechando o dia, a sequência vai para ${seq + 1}.` : undefined;

  // ---------- Edital por disciplina ----------
  const fracoPorDisciplina = new Map<string, string>();
  for (const f of fracos) {
    const t = topicoPorId.get(f.topico_id)!;
    if (!fracoPorDisciplina.has(t.disciplina_id)) fracoPorDisciplina.set(t.disciplina_id, t.nome);
  }

  // ---------- Semana da sequência ----------
  const fmtSemana = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
  const semana = Array.from({ length: 7 }, (_, i) => {
    const dia = somarDias(hoje, i - 6);
    return { dia, rotulo: i === 6 ? "hoje" : fmtSemana.format(new Date(`${dia}T12:00:00Z`)).replace(".", ""), feito: dias.has(dia) };
  });

  const fmtProva = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const nota = notaProjecao(proj, hoje);
  const faltamEvento = proximoEvento ? diasEntre(hoje, proximoEvento.data) : null;

  return (
    <>
      <TituloHoje data={dataTexto} titulo={titulo} sugestao={sugestao} />

      <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start xl:gap-7 2xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Coluna principal */}
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-7">
          {/* Missão de hoje */}
          <section className="grupo entrar order-1 p-4 sm:px-6 sm:py-5 xl:order-none" aria-labelledby="missao">
            <div className="mb-1.5 flex items-center gap-3.5" title={dicaMissao}>
              <Anel feitas={feitas} total={tarefas.length} />
              <h2 id="missao" className="text-[20px] font-extrabold tracking-[-0.02em] text-primaria sm:text-[22px]">
                Missão de hoje
              </h2>
              {restaMissao && <span className="mao ml-auto shrink-0 text-[18px] text-texto-3">{restaMissao}</span>}
            </div>

            {tarefas.length > 0 && (
              <ol className="flex flex-col gap-2.5 pt-1">
                {tarefas.map((t, i) => (
                  <li
                    key={t.chave}
                    title={t.detalhe}
                    className={`tarefa min-h-[66px] flex-wrap sm:flex-nowrap ${t.feita ? "tarefa-feita" : i === indiceAgora ? "tarefa-agora" : ""}`}
                  >
                    <span
                      className={`mao w-6 shrink-0 text-center text-[28px] leading-none font-bold ${t.feita ? "text-[#ccd3de]" : "text-[var(--numero-mao)]"}`}
                      aria-hidden
                    >
                      {i + 1}
                    </span>
                    <h3
                      className={`min-w-0 flex-1 text-[17px] leading-snug font-bold tracking-[-0.01em] sm:text-[18px] ${
                        t.feita ? "text-texto-3 line-through decoration-primaria/40 decoration-2" : ""
                      }`}
                    >
                      {t.titulo}
                      <span className="sr-only">. {t.detalhe}</span>
                    </h3>
                    {t.feita ? (
                      <span className="mao shrink-0 -rotate-3 text-[19px] font-bold text-verde">feito ✓</span>
                    ) : (
                      <div className="flex w-full items-center justify-end gap-3 pl-10 sm:w-auto sm:pl-0">
                        {!!t.minutos && <span className="mao text-[18px] text-texto-3">{t.minutos} min</span>}
                        {t.acao && (
                          <Link
                            href={t.acao.href}
                            className={`btn flex-1 sm:flex-none ${i === indiceAgora ? "btn-primario" : "btn-cinza"}`}
                          >
                            {t.acao.rotulo}
                          </Link>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Seu edital */}
          {disciplinas.length > 0 && (
            <section className="order-4 xl:order-none" aria-labelledby="seu-edital">
              <div className="mb-3 flex items-baseline justify-between gap-3 px-0.5">
                <h2 id="seu-edital" className="text-[19px] font-extrabold tracking-[-0.015em] text-primaria">
                  Seu edital
                </h2>
                <Link href={`/concursos/${concurso.id}`} className="text-[14px] text-texto-2 hover:text-primaria">
                  {estudados.length} de {topicos.length} tópicos
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
                {disciplinas.map((d) => {
                  const ts = topicos.filter((t) => t.disciplina_id === d.id);
                  const feitos = ts.filter((t) => t.status === "estudado").length;
                  const fraco = fracoPorDisciplina.get(d.id);
                  return (
                    <Link
                      key={d.id}
                      href={`/concursos/${concurso.id}#d-${d.id}`}
                      className="grupo flex flex-col px-4 pt-3.5 pb-4 transition-colors hover:border-primaria/30"
                    >
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 text-[16px] leading-tight font-bold text-balance">{d.nome}</span>
                        {fraco && (
                          <span
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-vermelho"
                            title={`${fraco} pede atenção`}
                            aria-label={`${fraco} pede atenção`}
                            role="img"
                          />
                        )}
                        <span
                          className="shrink-0 text-[13px] font-extrabold text-primaria/55"
                          title={d.peso > 0 ? `Peso ${d.peso} na prova` : "Fora da prova"}
                        >
                          {d.peso > 0 ? `×${d.peso}` : "fora"}
                        </span>
                      </span>
                      <span className="mt-auto flex items-center gap-2.5 pt-3">
                        <span className="min-w-0 flex-1">
                          <Barra valor={ts.length ? feitos / ts.length : 0} />
                        </span>
                        <span className="text-[13.5px] font-semibold text-texto-3 tabular-nums">
                          {feitos}/{ts.length}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Coluna lateral */}
        <div className="contents xl:flex xl:flex-col xl:gap-4">
          {/* Sequência e acerto */}
          <section className="grupo order-2 px-5 py-4 xl:order-none" aria-label="Sequência de dias estudando">
            <div className="flex items-center gap-2.5">
              <Chama />
              <p className="text-[34px] leading-none font-black tracking-[-0.03em] text-primaria tabular-nums">
                {seq}
                <span className="ml-1 text-[17px] font-bold tracking-normal text-texto-2">{seq === 1 ? "dia" : "dias"}</span>
              </p>
              {melhor > 0 && (
                <p className="ml-auto text-right text-[12.5px] leading-tight text-texto-3">
                  recorde
                  <span className="block text-[17px] font-extrabold text-texto-2 tabular-nums">
                    {melhor > seq ? melhor : "é hoje!"}
                  </span>
                </p>
              )}
            </div>
            {seq === 0 && <p className="mt-1 text-[14px] text-texto-2">Estude algo hoje para começar.</p>}
            <ol className="mt-3.5 flex justify-between">
              {semana.map((s) => (
                <li key={s.dia} className={`text-center text-[12px] font-semibold ${s.rotulo === "hoje" ? "text-texto" : "text-texto-3"}`}>
                  {s.rotulo}
                  <span
                    className={`bolinha mt-1.5 ${s.feito ? "bolinha-cheia" : s.rotulo === "hoje" ? "bolinha-hoje" : ""}`}
                    aria-label={s.feito ? "estudou" : "não estudou"}
                  />
                </li>
              ))}
            </ol>
            {acertos != null && (
              <p
                className="mt-3.5 flex items-center gap-2 border-t border-dashed border-borda pt-3 text-[14px] text-texto-2"
                title="Revisões em que você lembrou, nos últimos 30 dias"
              >
                <span className="grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-primaria bg-primaria-suave text-primaria">
                  <Check size={10} strokeWidth={3.4} aria-hidden />
                </span>
                <b className="text-[16px] font-extrabold text-primaria">{Math.round(acertos * 100)}%</b> de acerto em 30 dias
              </p>
            )}
          </section>

          {/* Prova */}
          <section className="grupo order-3 px-5 py-4 xl:order-none" aria-labelledby="prova">
            {concurso.data_prova && proj.diasParaProva !== null && proj.diasParaProva >= 0 ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-[44px] leading-none font-black tracking-[-0.035em] text-primaria tabular-nums">
                    {proj.diasParaProva}
                  </span>
                  <span className="text-[16px] font-semibold text-texto-2">{proj.diasParaProva === 1 ? "dia" : "dias"}</span>
                  <p className="ml-auto text-right text-[14px] leading-tight text-texto-2">
                    <span id="prova" className="block text-[15px] font-extrabold text-primaria">
                      Prova
                    </span>
                    {fmtProva.format(new Date(`${concurso.data_prova}T12:00:00Z`)).replace(/\./g, "")}
                  </p>
                </div>
                {nota && <p className="mao mt-2.5 text-[18.5px] leading-snug text-primaria">{nota}</p>}
              </>
            ) : (
              <>
                <h2 id="prova" className="text-[16px] font-extrabold text-primaria">
                  Prova
                </h2>
                <p className="mt-1 text-[14px] text-texto-2">
                  Data ainda não definida.{" "}
                  <Link href={`/concursos/${concurso.id}#datas`} className="font-semibold text-primaria">
                    Adicionar
                  </Link>
                </p>
              </>
            )}
            {proximoEvento && (
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-separador pt-2.5 text-[14.5px]">
                <span className="min-w-0 text-texto-2">
                  {proximoEvento.titulo}{" "}
                  <span className={faltamEvento !== null && faltamEvento <= 3 ? "font-semibold text-vermelho" : ""}>
                    em {dataCurta(proximoEvento.data)}
                  </span>
                </span>
                <Link href={`/concursos/${concurso.id}#datas`} className="shrink-0 text-[13.5px] font-bold text-primaria hover:underline">
                  Ver datas
                </Link>
              </div>
            )}
          </section>

          {/* Voltar nisso */}
          {fracos.length > 0 && (
            <section className="post-it order-5 mx-1 mt-2 xl:order-none" aria-labelledby="voltar-nisso">
              <h2 id="voltar-nisso" className="mao text-[21px] leading-none font-bold text-[#6b5414]">
                Voltar nisso
              </h2>
              <ul className="mt-2 flex flex-col">
                {fracos.slice(0, 4).map((f) => {
                  const n = f.erros + f.esquecimentos;
                  return (
                    <li key={f.topico_id}>
                      <Link href={`/topicos/${f.topico_id}`} className="mao block text-[18px] leading-snug hover:underline">
                        {topicoPorId.get(f.topico_id)!.nome}: {n} {n === 1 ? "erro" : "erros"}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function Anel({ feitas, total }: { feitas: number; total: number }) {
  const r = 21;
  const c = 2 * Math.PI * r;
  const p = total ? feitas / total : 0;
  return (
    <div className="relative h-13 w-13 shrink-0" role="img" aria-label={`${feitas} de ${total} feitas`}>
      <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90">
        <circle cx="26" cy="26" r={r} fill="none" stroke="var(--borda)" strokeWidth="6" />
        {p > 0 && (
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke="var(--primaria)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${c * p} ${c}`}
          />
        )}
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[14.5px] font-extrabold text-primaria tabular-nums">
        {feitas}/{total}
      </span>
    </div>
  );
}

function Chama() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path
        d="M12 2.5c1 3.2 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.4 1.1-3.9 2.3-5 .2 1.7 1 2.8 2 3.2-.4-3.6.2-6.6 1.2-9.2z"
        fill="var(--sol)"
        stroke="var(--sol-escuro)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function notaProjecao(p: ReturnType<typeof projecao>, hoje: string) {
  if (p.restantes === 0) return "edital todo estudado. agora é revisão e questões";
  if (p.diasParaTerminar === null) {
    return p.ritmoNecessario ? `estude ${ritmoInteiro(p.ritmoNecessario)} para fechar a tempo` : null;
  }
  const [, m, d] = somarDias(hoje, p.diasParaTerminar).split("-");
  if (p.noPrazo === false && p.ritmoNecessario) {
    return `no ritmo atual fecha em ${d}/${m}. suba para ${ritmoInteiro(p.ritmoNecessario)}`;
  }
  return p.noPrazo ? `dá tempo: no seu ritmo, fecha o edital em ${d}/${m}` : `no seu ritmo, fecha o edital em ${d}/${m}`;
}

/** Ritmo sempre em números inteiros: "2 tópicos por dia" ou "1 tópico a cada 3 dias". */
function ritmoInteiro(porDia: number) {
  if (porDia < 1) {
    const cada = Math.max(1, Math.floor(1 / porDia));
    return cada === 1 ? "1 tópico por dia" : `1 tópico a cada ${cada} dias`;
  }
  // arredonda para cima (para fechar a tempo), tolerando uma sobra pequena
  const n = Math.max(1, Math.ceil(porDia - 0.1));
  return `${n} ${n === 1 ? "tópico" : "tópicos"} por dia`;
}
