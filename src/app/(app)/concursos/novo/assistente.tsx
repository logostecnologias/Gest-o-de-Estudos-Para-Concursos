"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CalendarPlus, Check, FileText, Loader2, Plus, Trash2, X } from "lucide-react";
import { classificarSecoes, estruturarTrecho, extrairInfoEdital, extrairPesos, salvarConcurso } from "@/app/actions/concurso";
import { Antecedencias } from "@/components/antecedencias";
import {
  acharConteudoProgramatico,
  acharTabelaDeProvas,
  juntarLinhas,
  acharTitulos,
  dividirEmTrechos,
  ErroPDF,
  juntarArvores,
  lerPDF,
  recortarPorCargo,
  type BlocoProva,
  type DisciplinaRascunho,
} from "@/lib/edital";
import { lembretesPadrao, semProvaEscrita, TIPOS, TIPOS_EVENTO, trechoParaInfo, type TipoEvento } from "@/lib/eventos";
import { dominio, normalizarLink } from "@/lib/links";

type Etapa = "envio" | "dados" | "conteudo" | "estrutura" | "datas";
const ETAPAS: { id: Etapa; rotulo: string }[] = [
  { id: "envio", rotulo: "Edital" },
  { id: "dados", rotulo: "Dados" },
  { id: "conteudo", rotulo: "Conteúdo" },
  { id: "estrutura", rotulo: "Tópicos" },
  { id: "datas", rotulo: "Datas" },
];

type EventoRascunho = {
  chave: string;
  incluir: boolean;
  titulo: string;
  tipo: TipoEvento;
  data: string;
  lembrar: number[];
  origem: "edital" | "manual";
  link: string | null;
};

const hojeISO = () => new Date().toLocaleDateString("en-CA");
let seq = 0;
const novaChave = () => `k${++seq}`;

const FALHA_REDE = "A conexão caiu ou o servidor demorou demais. Isso acontece no celular quando a tela apaga ou a internet oscila.";

/**
 * Chamada ao servidor com tempo máximo. No celular a requisição pode morrer sem avisar
 * (tela apagou, troca de rede): sem isto, a tela ficaria carregando para sempre.
 */
async function chamar<T>(p: Promise<T>, ms = 100_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, rejeitar) => {
        timer = setTimeout(() => rejeitar(new Error("tempo esgotado")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

type Parcial = { nome: string; topicos: string[]; bloco?: string | null }[][];

export function Assistente() {
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>("envio");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const [texto, setTexto] = useState("");
  const [colar, setColar] = useState(false);
  const [nome, setNome] = useState("");
  const [cargo, setCargo] = useState("");
  const [cargos, setCargos] = useState<string[]>([]);
  const [banca, setBanca] = useState("");
  const [site, setSite] = useState("");
  const [dataProva, setDataProva] = useState("");
  const [conteudo, setConteudo] = useState("");
  // Conteúdo programático de todos os cargos, antes do recorte (para desfazer).
  const [conteudoTodos, setConteudoTodos] = useState("");
  const [recorteDe, setRecorteDe] = useState<string | null>(null);
  // Blocos da prova do cargo (questões e peso), lidos da tabela de provas do edital.
  const [blocos, setBlocos] = useState<BlocoProva[]>([]);
  const [blocosDe, setBlocosDe] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<{ atual: number; total: number } | null>(null);
  // Se a organização parar no meio (rede caiu), guarda o que já foi feito para continuar dali.
  const [retomar, setRetomar] = useState<{ trechos: string[]; arvores: Parcial } | null>(null);
  // Seleção só por títulos/experiência/entrevista: não há matérias para estudar.
  const [semProva, setSemProva] = useState(false);
  const [disciplinas, setDisciplinas] = useState<DisciplinaRascunho[]>([]);
  const [eventos, setEventos] = useState<EventoRascunho[]>([]);
  const inputArquivo = useRef<HTMLInputElement>(null);

  // Segundos até a próxima tentativa, quando a IA está no limite por minuto.
  const [espera, setEspera] = useState<number | null>(null);
  const avisoEspera = espera ? `A IA está atendendo muita gente agora. Tento de novo em ${espera} s…` : undefined;

  /**
   * Chama a IA pelo servidor. Se ela estiver no limite POR MINUTO, o servidor devolve quanto esperar:
   * a espera acontece aqui no aparelho (o servidor não pode esperar: é cortado em 60 s), com contagem
   * na tela, e o mesmo pedido sai de novo. Limite por DIA não tem espera: vira mensagem com prazo.
   */
  async function naVez<R extends { ok: boolean }>(fazer: () => Promise<R>): Promise<R> {
    for (let tentativa = 0; ; tentativa++) {
      const r = await chamar(fazer());
      const segundos = (r as { esperar?: number }).esperar;
      if (r.ok || !segundos || tentativa >= 4) return r;
      for (let s = Math.ceil(segundos) + 1; s > 0; s--) {
        setEspera(s);
        await new Promise((pronto) => setTimeout(pronto, 1000));
      }
      setEspera(null);
    }
  }

  // Lida num evento (não na renderização), por causa do prerender do Cache Components.
  const [hoje, setHoje] = useState("");

  // ---------- 1. Envio ----------
  async function processarTexto(t: string) {
    const hoje = hojeISO();
    setHoje(hoje);
    setTexto(t);
    const cp = juntarLinhas(acharConteudoProgramatico(t));
    setConteudo(cp);
    setConteudoTodos(cp);
    setRecorteDe(null);
    setOcupado("Lendo órgão, cargos e cronograma…");
    const r = await naVez(() => extrairInfoEdital(trechoParaInfo(t))).catch(
      () => ({ ok: false, erro: "a conexão caiu ou o servidor demorou demais" }) as const,
    );
    setOcupado(null);
    if (r.ok) {
      setSemProva(r.info.sem_prova || semProvaEscrita(t));
      setNome(r.info.orgao ?? "");
      setBanca(r.info.banca ?? "");
      setSite(r.info.site ?? "");
      setCargos(r.info.cargos);
      if (r.info.cargos.length === 1) setCargo(r.info.cargos[0]);
      setDataProva(r.info.data_prova ?? "");
      const evs: EventoRascunho[] = r.info.eventos.map((e) => ({
        chave: novaChave(),
        incluir: e.data >= hoje,
        titulo: e.titulo,
        tipo: e.tipo,
        data: e.data,
        lembrar: lembretesPadrao(e.tipo),
        origem: "edital",
        link: e.link ?? null,
      }));
      if (r.info.data_prova && !evs.some((e) => e.tipo === "prova")) {
        evs.push({
          chave: novaChave(),
          incluir: r.info.data_prova >= hoje,
          titulo: "Prova objetiva",
          tipo: "prova",
          data: r.info.data_prova,
          lembrar: lembretesPadrao("prova"),
          origem: "edital",
          link: null,
        });
      }
      setEventos(evs.sort((a, b) => a.data.localeCompare(b.data)));
    } else {
      setSemProva(semProvaEscrita(t));
      setErro(`Não consegui ler os dados automaticamente (${r.erro}). Preencha abaixo.`);
    }
    setEtapa("dados");
  }

  async function aoEscolherArquivo(f: File | undefined) {
    if (!f) return;
    setErro(null);
    setOcupado("Abrindo o PDF…");
    try {
      const t = await lerPDF(f);
      if (t.replace(/\s/g, "").length < 200) {
        setOcupado(null);
        setErro("Esse PDF parece ser uma imagem escaneada, sem texto. Cole o texto do edital no lugar.");
        setColar(true);
        return;
      }
      await processarTexto(t);
    } catch (e) {
      setOcupado(null);
      setErro(e instanceof ErroPDF ? e.message : "Não consegui abrir esse PDF. Tente de novo ou cole o texto do edital.");
      if (e instanceof ErroPDF) setColar(true);
    }
  }

  // ---------- 3. Recortar o conteúdo do cargo escolhido ----------
  async function irParaConteudo() {
    setErro(null);
    const c = cargo.trim();
    if (c && c !== recorteDe) {
      setOcupado(`Separando o conteúdo de ${c}…`);
      const r = await naVez(() => classificarSecoes(acharTitulos(conteudoTodos), c)).catch(
        () => ({ ok: false, erro: FALHA_REDE }) as const,
      );
      const recorte = r.ok ? recortarPorCargo(conteudoTodos, r.marcas) : null;
      setOcupado(null);
      setConteudo(recorte ?? conteudoTodos);
      setRecorteDe(recorte ? c : null);
      // Sem títulos de outros cargos (edital de um cargo só): não há o que recortar, nem o que avisar.
      const soUmCargo = r.ok && !r.marcas.outro_cargo.length;
      if (!recorte && !soUmCargo) setErro(`Não consegui separar sozinho o conteúdo de ${c}. Apague o que for de outros cargos antes de organizar.`);
    }
    setEtapa("conteudo");
  }

  // ---------- 4. Organizar conteúdo com IA ----------
  async function organizar(continuar?: { trechos: string[]; arvores: Parcial }) {
    setErro(null);
    setRetomar(null);
    // Trechos pequenos: a resposta (os tópicos copiados) precisa caber no teto de saída da IA.
    const trechos = continuar?.trechos ?? dividirEmTrechos(conteudo, 4_500);
    const arvores: Parcial = continuar ? [...continuar.arvores] : [];
    setProgresso({ atual: arvores.length, total: trechos.length });

    // Pesos da prova: lidos uma vez por cargo. Se falhar, segue com peso 1 (editável).
    let bl = blocos;
    const c = cargo.trim();
    if (c && blocosDe !== c) {
      const tabela = acharTabelaDeProvas(texto, c);
      const r = tabela ? await naVez(() => extrairPesos(tabela, c)).catch(() => null) : null;
      bl = r?.ok ? r.blocos : [];
      setBlocos(bl);
      setBlocosDe(c);
    }
    const nomesBlocos = bl.filter((b) => b.objetiva !== false).map((b) => b.nome);

    for (let i = arvores.length; i < trechos.length; i++) {
      setProgresso({ atual: i + 1, total: trechos.length });
      const anterior = arvores.at(-1);
      const r = await naVez(() => estruturarTrecho(trechos[i], cargo, nomesBlocos, anterior?.at(-1)?.nome)).catch(
        () => ({ ok: false, erro: FALHA_REDE }) as const,
      );
      if (!r.ok) {
        setProgresso(null);
        setErro(`Parei no trecho ${i + 1} de ${trechos.length}. ${r.erro}`);
        setRetomar({ trechos, arvores });
        return;
      }
      arvores.push(r.arvore.disciplinas);
    }
    setProgresso(null);
    const juntas = juntarArvores(arvores, bl);
    if (!juntas.length) {
      setErro("Não encontrei disciplinas nesse trecho. Confira se ele contém o conteúdo programático.");
      return;
    }
    setDisciplinas(juntas);
    setEtapa("estrutura");
  }

  // ---------- 5. Salvar ----------
  async function salvar() {
    setErro(null);
    setOcupado("Salvando…");
    const r = await chamar(salvarConcurso({
      nome,
      cargo: cargo || null,
      banca: banca || null,
      link: site || null,
      data_prova: dataProva || null,
      disciplinas: disciplinas.map((d) => ({ nome: d.nome, peso: d.peso, topicos: d.topicos })),
      eventos: eventos
        .filter((e) => e.incluir && e.titulo.trim() && e.data)
        .map((e) => ({ titulo: e.titulo, tipo: e.tipo, data: e.data, lembrar_dias: e.lembrar, origem: e.origem, link: e.link })),
    })).catch(() => ({ ok: false, erro: `${FALHA_REDE} Toque em "Criar" de novo.` }) as const);
    if (!r.ok) {
      setOcupado(null);
      setErro(r.erro);
      return;
    }
    router.push(`/concursos/${r.id}`);
  }

  const indice = ETAPAS.findIndex((e) => e.id === etapa);
  const atualizarDisc = (k: string, f: (d: DisciplinaRascunho) => DisciplinaRascunho) =>
    setDisciplinas((ds) => ds.map((d) => (d.chave === k ? f(d) : d)));
  const atualizarEv = (k: string, f: Partial<EventoRascunho>) =>
    setEventos((es) => es.map((e) => (e.chave === k ? { ...e, ...f } : e)));
  const totalTopicos = disciplinas.reduce((s, d) => s + d.topicos.length, 0);

  return (
    <div className="space-y-6">
      {/* Progresso dos passos */}
      <ol className="flex gap-1.5" aria-label="Passos">
        {ETAPAS.map((e, i) => (
          <li key={e.id} className="flex-1" aria-current={i === indice ? "step" : undefined}>
            <div className={`h-1 rounded-full ${i <= indice ? "bg-primaria" : "bg-preenchimento"}`} />
            <span className={`mt-1.5 block text-[12px] ${i === indice ? "font-semibold text-texto" : "text-texto-2"}`}>
              {e.rotulo}
            </span>
          </li>
        ))}
      </ol>

      {erro && (
        <p role="alert" className="rounded-[14px] bg-vermelho/10 px-4 py-3 text-[15px] text-vermelho">
          {erro}
        </p>
      )}

      {/* 1. Envio */}
      {etapa === "envio" && (
        <section className="entrar space-y-4">
          {ocupado ? (
            <Carregando texto={ocupado} detalhe={avisoEspera} />
          ) : (
            <>
              <button
                type="button"
                onClick={() => inputArquivo.current?.click()}
                className="grupo flex w-full flex-col items-center gap-3 border-2 border-dashed border-separador px-6 py-12 text-center transition-colors active:bg-preenchimento"
              >
                <span className="icone-linha h-14! w-14! rounded-[16px]!" style={{ color: "var(--primaria)" }}>
                  <FileText size={28} aria-hidden />
                </span>
                <span className="text-[20px] font-semibold tracking-tight">Escolher PDF do edital</span>
                <span className="max-w-xs text-[15px] text-texto-2">
                  O arquivo é lido no seu aparelho. Só os trechos necessários vão para a IA.
                </span>
              </button>
              <input
                ref={inputArquivo}
                type="file"
                accept="application/pdf"
                className="sr-only"
                onChange={(e) => aoEscolherArquivo(e.target.files?.[0])}
              />
              {colar ? (
                <div className="space-y-3">
                  <textarea
                    className="campo min-h-56!"
                    placeholder="Cole aqui o texto do edital"
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                  />
                  <button className="btn btn-primario w-full" disabled={texto.trim().length < 200} onClick={() => processarTexto(texto)}>
                    Continuar
                  </button>
                </div>
              ) : (
                <button className="btn btn-texto mx-auto block" onClick={() => setColar(true)}>
                  Prefiro colar o texto
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* 2. Dados */}
      {etapa === "dados" && ocupado && (
        <section className="entrar">
          <Carregando texto={ocupado} detalhe={avisoEspera} />
        </section>
      )}

      {etapa === "dados" && !ocupado && (
        <section className="entrar space-y-4">
          <p className="px-1 text-[15px] text-texto-2">Confira o que a IA encontrou no edital.</p>
          <Campo rotulo="Concurso">
            <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: DETRAN-MA 2026" />
          </Campo>
          <Campo rotulo="Seu cargo">
            {cargos.length > 1 ? (
              <select className="campo" value={cargo} onChange={(e) => setCargo(e.target.value)}>
                <option value="">Escolha o cargo</option>
                {cargos.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            ) : (
              <input className="campo" value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex.: Analista de Trânsito" />
            )}
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Banca">
              <input className="campo" value={banca} onChange={(e) => setBanca(e.target.value)} placeholder="Ex.: FGV" />
            </Campo>
            <Campo rotulo="Data da prova">
              <input className="campo" type="date" value={dataProva} onChange={(e) => setDataProva(e.target.value)} />
            </Campo>
          </div>
          <Campo rotulo="Site oficial do concurso">
            <input
              className="campo"
              type="url"
              inputMode="url"
              value={site}
              onChange={(e) => setSite(e.target.value)}
              placeholder="Ex.: https://www.banca.org.br"
            />
            <span className="mt-1.5 block px-1 text-[13px] leading-snug text-texto-2">
              {site && normalizarLink(site)
                ? `Leva para ${dominio(normalizarLink(site)!)}. Os lembretes das datas abrem este site.`
                : site
                  ? "Esse endereço não parece válido. Use o endereço completo, começando com https://"
                  : "Não achei um site no edital. Se souber o da banca, cole aqui."}
            </span>
          </Campo>
          {semProva ? (
            <>
              <div className="grupo space-y-1.5 p-4 text-[15px] leading-snug">
                <p className="font-semibold">Esta seleção não tem prova escrita</p>
                <p className="text-texto-2">
                  Pelo edital, a seleção é só por análise de títulos, currículo ou experiência. Não há matérias para
                  estudar, então vou criar o concurso com o cronograma e os lembretes de cada prazo.
                </p>
              </div>
              <button
                className="btn btn-primario w-full"
                disabled={!nome.trim() || (!!site.trim() && !normalizarLink(site))}
                onClick={() => {
                  setDisciplinas([]);
                  setEtapa("datas");
                }}
              >
                Continuar para as datas
              </button>
              <button className="btn-texto w-full text-[14px]" onClick={() => setSemProva(false)}>
                Tem prova, sim: organizar as matérias
              </button>
            </>
          ) : (
            <button
              className="btn btn-primario w-full"
              disabled={!nome.trim() || (!!site.trim() && !normalizarLink(site))}
              onClick={irParaConteudo}
            >
              Continuar
            </button>
          )}
        </section>
      )}

      {/* 3. Conteúdo programático */}
      {etapa === "conteudo" && (
        <section className="entrar space-y-4">
          {progresso ? (
            <Carregando
              texto={`Organizando o conteúdo (${progresso.atual} de ${progresso.total})…`}
              detalhe={avisoEspera ?? "Editais grandes levam um minuto. Não feche esta tela."}
            />
          ) : (
            <>
              <p className="px-1 text-[15px] text-texto-2">
                {recorteDe
                  ? `Deixei só os conhecimentos comuns e os de ${recorteDe}. Confira e apague o que ainda sobrar de outros cargos.`
                  : "Separei o que parece ser o conteúdo programático. Apague o que for de outros cargos para a IA focar no seu."}
              </p>
              <textarea
                className="campo min-h-[60dvh]! text-[15px]! leading-relaxed!"
                value={conteudo}
                onChange={(e) => {
                  setConteudo(e.target.value);
                  setRetomar(null);
                }}
                aria-label="Conteúdo programático"
              />
              <div className="flex items-center justify-between px-1 text-[13px] text-texto-2">
                <span>{conteudo.length.toLocaleString("pt-BR")} caracteres</span>
                {recorteDe ? (
                  <button className="btn-texto min-h-0! text-[13px]" onClick={() => { setConteudo(conteudoTodos); setRecorteDe(null); setRetomar(null); }}>
                    Ver o conteúdo de todos os cargos
                  </button>
                ) : (
                  conteudo !== juntarLinhas(texto) && (
                    <button className="btn-texto min-h-0! text-[13px]" onClick={() => { setConteudo(juntarLinhas(texto)); setRetomar(null); }}>
                      Usar o edital inteiro
                    </button>
                  )
                )}
              </div>
              {retomar ? (
                <button className="btn btn-primario w-full" onClick={() => organizar(retomar)}>
                  Continuar de onde parou ({retomar.arvores.length} de {retomar.trechos.length} prontos)
                </button>
              ) : (
                <button className="btn btn-primario w-full" disabled={conteudo.trim().length < 50} onClick={() => organizar()}>
                  Organizar com IA
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* 4. Estrutura */}
      {etapa === "estrutura" && (
        <section className="entrar space-y-5">
          <p className="px-1 text-[15px] text-texto-2">
            {disciplinas.length} disciplinas e {totalTopicos} tópicos.{" "}
            {disciplinas.some((d) => d.bloco)
              ? "Os pesos vieram da tabela de provas do edital; confira."
              : "Não achei os pesos no edital; ajuste o peso de cada disciplina."}{" "}
            Disciplinas de peso maior recebem mais tópicos no seu plano (peso 2 = o dobro de peso 1).
          </p>
          {blocos.some((b) => b.objetiva !== false && (b.questoes || b.peso)) && (
            <div className="grupo px-4 py-3 text-[14px] text-texto-2">
              {blocos
                .filter((b) => b.objetiva !== false)
                .map((b) => (
                  <p key={b.nome}>
                    <span className="font-medium text-texto">{b.nome}</span>
                    {b.questoes ? ` · ${b.questoes} questões` : ""}
                    {b.peso ? ` · peso ${b.peso}` : ""}
                  </p>
                ))}
            </div>
          )}
          {disciplinas.map((d) => (
            <div key={d.chave} className="grupo">
              <div className="linha gap-2">
                <input
                  className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none"
                  value={d.nome}
                  aria-label="Nome da disciplina"
                  onChange={(e) => atualizarDisc(d.chave, (x) => ({ ...x, nome: e.target.value }))}
                />
                <label className="flex items-center gap-1.5 text-[13px] text-texto-2">
                  Peso
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    inputMode="decimal"
                    className="campo min-h-9! w-16 px-2! py-1! text-center text-[15px]!"
                    value={d.peso}
                    onChange={(e) => atualizarDisc(d.chave, (x) => ({ ...x, peso: Number(e.target.value) || 0 }))}
                  />
                </label>
                <button
                  className="grid h-9 w-9 place-items-center rounded-full text-vermelho active:bg-preenchimento"
                  aria-label={`Remover ${d.nome}`}
                  onClick={() => setDisciplinas((ds) => ds.filter((x) => x.chave !== d.chave))}
                >
                  <Trash2 size={18} />
                </button>
              </div>
              {d.topicos.map((t, i) => (
                <div key={i} className="linha min-h-11! py-2!">
                  <span className="flex-1 text-[15px] leading-snug">{t}</span>
                  <button
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-texto-3 active:bg-preenchimento"
                    aria-label="Remover tópico"
                    onClick={() => atualizarDisc(d.chave, (x) => ({ ...x, topicos: x.topicos.filter((_, j) => j !== i) }))}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
              <NovoItem
                placeholder="Adicionar tópico"
                onAdd={(t) => atualizarDisc(d.chave, (x) => ({ ...x, topicos: [...x.topicos, t] }))}
              />
            </div>
          ))}
          <div className="grupo">
            <NovoItem
              placeholder="Adicionar disciplina"
              onAdd={(n) => setDisciplinas((ds) => [...ds, { chave: novaChave(), nome: n, peso: 1, topicos: [] }])}
            />
          </div>
          <div className="flex gap-2.5">
            <button className="btn btn-cinza" onClick={() => setEtapa("conteudo")}>Voltar</button>
            <button
              className="btn btn-primario flex-1"
              disabled={!disciplinas.some((d) => d.topicos.length)}
              onClick={() => setEtapa("datas")}
            >
              Continuar
            </button>
          </div>
        </section>
      )}

      {/* 5. Datas e lembretes */}
      {etapa === "datas" && (
        <section className="entrar space-y-4">
          <p className="px-1 text-[15px] text-texto-2">
            {eventos.some((e) => e.origem === "edital")
              ? "Datas que encontrei no edital, com lembretes sugeridos. Confira com o edital oficial: a IA pode errar uma data."
              : "Não encontrei o cronograma no edital. Adicione as datas importantes para receber lembretes."}
          </p>
          {eventos.map((e) => (
            <div key={e.chave} className={`grupo p-4 transition-opacity ${e.incluir ? "" : "opacity-50"}`}>
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={e.incluir}
                  aria-label={e.incluir ? "Não lembrar desta data" : "Lembrar desta data"}
                  onClick={() => atualizarEv(e.chave, { incluir: !e.incluir })}
                  className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                    e.incluir ? "border-primaria bg-primaria text-white" : "border-texto-3"
                  }`}
                >
                  {e.incluir && <Check size={14} strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1 space-y-3">
                  <input
                    className="w-full bg-transparent text-[17px] font-semibold outline-none"
                    value={e.titulo}
                    aria-label="Nome da data"
                    onChange={(ev) => atualizarEv(e.chave, { titulo: ev.target.value })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      className="campo min-h-10! py-2! text-[15px]!"
                      value={e.data}
                      aria-label="Data"
                      onChange={(ev) => atualizarEv(e.chave, { data: ev.target.value })}
                    />
                    <select
                      className="campo min-h-10! py-2! text-[15px]!"
                      value={e.tipo}
                      aria-label="Tipo"
                      onChange={(ev) => atualizarEv(e.chave, { tipo: ev.target.value as TipoEvento })}
                    >
                      {TIPOS.map((t) => (
                        <option key={t} value={t}>{TIPOS_EVENTO[t].rotulo}</option>
                      ))}
                    </select>
                  </div>
                  {e.incluir && (
                    <Antecedencias valor={e.lembrar} onChange={(v) => atualizarEv(e.chave, { lembrar: v })} dataEvento={e.data} hoje={hoje} />
                  )}
                  {e.data && hoje && e.data < hoje && <p className="text-[13px] text-texto-2">Essa data já passou.</p>}
                </div>
              </div>
            </div>
          ))}
          <button
            className="btn btn-cinza w-full"
            onClick={() =>
              setEventos((es) => [
                ...es,
                { chave: novaChave(), incluir: true, titulo: "", tipo: "outro", data: "", lembrar: lembretesPadrao("outro"), origem: "manual", link: null },
              ])
            }
          >
            <CalendarPlus size={18} aria-hidden /> Adicionar data
          </button>
          <div className="flex gap-2.5 pt-2">
            <button className="btn btn-cinza" onClick={() => setEtapa(semProva ? "dados" : "estrutura")} disabled={!!ocupado}>Voltar</button>
            <button className="btn btn-primario flex-1" onClick={salvar} disabled={!!ocupado}>
              {ocupado ? <Loader2 className="animate-spin" size={20} /> : null}
              {semProva ? "Criar concurso" : "Criar plano de estudo"}
            </button>
          </div>
        </section>
      )}

    </div>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      {children}
    </label>
  );
}

function Carregando({ texto, detalhe }: { texto: string; detalhe?: string }) {
  return (
    <div className="grupo flex flex-col items-center gap-3 px-6 py-12 text-center" role="status">
      <Loader2 size={30} className="animate-spin text-primaria" aria-hidden />
      <p className="text-[17px] font-medium">{texto}</p>
      {detalhe && <p className="text-[15px] text-texto-2">{detalhe}</p>}
    </div>
  );
}

function NovoItem({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  const add = () => {
    if (v.trim()) {
      onAdd(v.trim());
      setV("");
    }
  };
  return (
    <form
      className="linha min-h-11! py-1.5!"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <Plus size={18} className="shrink-0 text-primaria" aria-hidden />
      <input
        className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-primaria"
        placeholder={placeholder}
        value={v}
        onChange={(e) => setV(e.target.value)}
      />
      {v && <button className="btn-texto min-h-8! text-[15px]">Adicionar</button>}
    </form>
  );
}
