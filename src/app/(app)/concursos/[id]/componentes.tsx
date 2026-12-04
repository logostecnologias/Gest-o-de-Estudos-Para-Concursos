"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Check, ChevronRight, ExternalLink, Globe, Plus, Trash2 } from "lucide-react";
import { adicionarTopico, atualizarLinkConcurso, atualizarPeso, excluirConcurso, excluirEvento, marcarEstudado, salvarEvento } from "@/app/actions/concurso";
import { Antecedencias } from "@/components/antecedencias";
import { BotaoConfirmar } from "@/components/confirmar";
import { lembretesPadrao, rotuloAntecedencia, TIPOS, TIPOS_EVENTO, type TipoEvento } from "@/lib/eventos";
import { dominio, normalizarLink } from "@/lib/links";
import type { Evento, Topico } from "@/lib/tipos";

// ---------- Tópicos ----------

export function TopicoLinha({ topico, cards }: { topico: Topico; cards: number }) {
  const [pendente, iniciar] = useTransition();
  const [otimista, setOtimista] = useState<boolean | null>(null);
  const estudado = otimista ?? topico.status === "estudado";

  return (
    <div className="linha py-2.5! pr-4! pl-5!">
      <button
        type="button"
        role="checkbox"
        aria-checked={estudado}
        aria-label={estudado ? "Marcar como não estudado" : "Marcar como estudado"}
        disabled={pendente}
        onClick={() => {
          setOtimista(!estudado);
          iniciar(async () => {
            await marcarEstudado(topico.id, !estudado);
            setOtimista(null);
          });
        }}
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors ${
          estudado ? "border-verde bg-verde text-white" : "border-texto-3"
        }`}
      >
        {estudado && <Check size={14} strokeWidth={3} />}
      </button>
      <Link href={`/topicos/${topico.id}`} className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg">
        <span className={`flex-1 text-[15px] leading-snug group-hover:text-primaria ${estudado ? "text-texto-2" : ""}`}>{topico.nome}</span>
        {cards > 0 && <span className="chip shrink-0 px-2! py-0.5! text-[12px]!">{cards}</span>}
        <ChevronRight size={18} className="shrink-0 text-texto-3" aria-hidden />
      </Link>
    </div>
  );
}

export function AdicionarTopico({ disciplinaId }: { disciplinaId: string }) {
  const [nome, setNome] = useState("");
  const [pendente, iniciar] = useTransition();
  return (
    <form
      className="linha min-h-11! py-1.5!"
      onSubmit={(e) => {
        e.preventDefault();
        if (!nome.trim()) return;
        iniciar(async () => {
          await adicionarTopico(disciplinaId, nome);
          setNome("");
        });
      }}
    >
      <Plus size={18} className="shrink-0 text-primaria" aria-hidden />
      <input
        className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-primaria"
        placeholder="Adicionar tópico"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        disabled={pendente}
      />
      {nome && (
        <button className="btn-texto min-h-8! text-[15px]" disabled={pendente}>
          Adicionar
        </button>
      )}
    </form>
  );
}

export function PesoDisciplina({ disciplinaId, peso }: { disciplinaId: string; peso: number }) {
  const [valor, setValor] = useState(String(peso));
  const [, iniciar] = useTransition();
  return (
    <label className="flex items-center gap-2 text-[13.5px] text-texto-2">
      Peso na prova
      <input
        type="number"
        min={0}
        max={100}
        step={0.5}
        inputMode="decimal"
        className="w-14 rounded-lg border border-borda bg-superficie px-2 py-0.5 text-center text-[13.5px] text-texto outline-none focus:border-primaria"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        onBlur={() => {
          const n = Number(valor);
          if (Number.isFinite(n) && n !== peso) iniciar(() => atualizarPeso(disciplinaId, n));
        }}
      />
    </label>
  );
}

export function ExcluirConcurso({ id, nome }: { id: string; nome: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  return (
    <BotaoConfirmar
      className="btn btn-texto text-[14px]! font-normal! text-texto-3! hover:text-vermelho!"
      disabled={pendente}
      titulo={`Excluir "${nome}"?`}
      texto="Tópicos, cards, erros e datas deste concurso serão apagados. Não dá para desfazer."
      rotuloConfirmar="Excluir concurso"
      onConfirmar={() =>
        iniciar(async () => {
          await excluirConcurso(id);
          router.replace("/concursos");
        })
      }
    >
      <Trash2 size={15} aria-hidden /> Excluir
    </BotaoConfirmar>
  );
}

// ---------- Datas e lembretes ----------

const fmtMes = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const fmtSemana = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  timeZone: "UTC",
});
const fmtCurtoAno = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const faltam = (hoje: string, d: string) =>
  Math.round((new Date(`${d}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000);

export function Datas({
  concursoId,
  site,
  eventos,
  hoje,
  horaLembrete,
}: {
  concursoId: string;
  site: string | null;
  eventos: Evento[];
  hoje: string;
  horaLembrete: number;
}) {
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const [verPassadas, setVerPassadas] = useState(false);
  const futuras = eventos.filter((e) => e.data >= hoje);
  const passadas = eventos.filter((e) => e.data < hoje);
  const proximaId = futuras[0]?.id;

  // Agrupa por mês: o cronograma de um edital tem 15–25 datas; sem grupos vira uma parede.
  const grupos: { mes: string; itens: Evento[] }[] = [];
  for (const e of futuras) {
    const mes = fmtMes.format(new Date(`${e.data}T12:00:00Z`));
    if (grupos.at(-1)?.mes !== mes) grupos.push({ mes, itens: [] });
    grupos.at(-1)!.itens.push(e);
  }

  const linha = (e: Evento) =>
    editando === e.id ? (
      <FormEvento key={e.id} concursoId={concursoId} evento={e} hoje={hoje} onFechar={() => setEditando(null)} />
    ) : (
      <div key={e.id} className="flex items-center gap-1">
        <EventoLinha
          evento={e}
          proxima={e.id === proximaId}
          passada={e.data < hoje}
          faltam={faltam(hoje, e.data)}
          onClick={() => setEditando(e.id)}
        />
        {e.data >= hoje && <LinkExterno link={e.link ?? site} />}
      </div>
    );

  return (
    <div className="grupo flex flex-col xl:min-h-0">
      {/* No computador o cronograma é um painel da altura da tela que rola por dentro. */}
      <div className="rolagem-fina xl:min-h-0 xl:overflow-y-auto">
        {futuras.length === 0 && editando !== "novo" && <p className="px-5 py-4 text-[15px] text-texto-2">Nenhuma data pela frente.</p>}
        {grupos.map((g) => (
          <div key={g.mes} className="px-2 pt-3 pb-1 not-first:border-t not-first:border-separador">
            <p className="px-3 pb-1 text-[13px] font-medium text-texto-2 first-letter:uppercase">{g.mes}</p>
            {g.itens.map(linha)}
          </div>
        ))}

        {passadas.length > 0 && (
          <div className="border-t border-separador px-2 py-1.5">
            <button
              className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-[13.5px] text-texto-2 hover:bg-superficie-2"
              aria-expanded={verPassadas}
              onClick={() => setVerPassadas(!verPassadas)}
            >
              <ChevronRight size={16} className={`transition-transform ${verPassadas ? "rotate-90" : ""}`} aria-hidden />
              {passadas.length} {passadas.length === 1 ? "data que já passou" : "datas que já passaram"}
            </button>
            {verPassadas && passadas.map(linha)}
          </div>
        )}
      </div>

      <div className="border-t border-separador px-2 py-1.5">
        {editando === "novo" ? (
          <FormEvento concursoId={concursoId} hoje={hoje} onFechar={() => setEditando(null)} />
        ) : (
          <button
            className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-[14.5px] font-medium text-primaria hover:bg-superficie-2"
            onClick={() => setEditando("novo")}
          >
            <Plus size={17} aria-hidden /> Adicionar data
          </button>
        )}
      </div>
      <p className="border-t border-separador bg-superficie-2 px-5 py-3 text-[13px] leading-snug text-texto-2">
        <Bell size={13} className="mr-1.5 inline -translate-y-px" aria-hidden />
        Os avisos chegam às {String(horaLembrete).padStart(2, "0")}h. Toque numa data para escolher quando ser avisado.
      </p>
    </div>
  );
}

function EventoLinha({
  evento: e,
  proxima,
  passada,
  faltam,
  onClick,
}: {
  evento: Evento;
  proxima: boolean;
  passada: boolean;
  faltam: number;
  onClick: () => void;
}) {
  const prova = e.tipo === "prova";
  const d = new Date(`${e.data}T12:00:00Z`);
  return (
    <button
      onClick={onClick}
      title={e.lembrar_dias.length ? `Avisar: ${e.lembrar_dias.map(rotuloAntecedencia).join(", ")}` : "Sem aviso"}
      className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-superficie-2 ${
        proxima ? "bg-primaria-suave/70 hover:bg-primaria-suave" : ""
      } ${passada ? "opacity-55" : ""}`}
    >
      <span className="w-8 shrink-0 text-center leading-none">
        <span className={`block text-[17px] font-semibold tabular-nums ${prova || proxima ? "text-primaria" : ""}`}>{d.getUTCDate()}</span>
        <span className="mt-0.5 block text-[11px] text-texto-3">{fmtSemana.format(d).replace(".", "")}</span>
      </span>
      <span className={`min-w-0 flex-1 text-[14.5px] leading-snug ${prova ? "font-semibold" : ""}`}>
        {passada && <span className="text-texto-3">{fmtCurtoAno.format(d)} </span>}
        {e.titulo}
      </span>
      {proxima && faltam > 0 && (
        <span className="shrink-0 text-[12.5px] font-medium text-primaria tabular-nums">
          {faltam === 1 ? "amanhã" : `em ${faltam} dias`}
        </span>
      )}
      {proxima && faltam === 0 && <span className="shrink-0 text-[12.5px] font-medium text-primaria">hoje</span>}
      {!proxima && !passada && e.lembrar_dias.length === 0 && (
        <BellOff size={14} className="shrink-0 text-texto-3" aria-label="Sem aviso" />
      )}
    </button>
  );
}

/** Abre a disciplina do link (#d-…) vinda da tela Hoje ou de um tópico. */
export function AbrirAlvo() {
  useEffect(() => {
    const abrir = (id: string) => {
      const alvo = document.getElementById(id);
      if (!(alvo instanceof HTMLDetailsElement)) return false;
      alvo.open = true;
      alvo.scrollIntoView({ block: "start", behavior: "smooth" });
      return true;
    };
    abrir(decodeURIComponent(location.hash.slice(1)));

    // Atalhos do menu lateral para uma disciplina desta mesma página: abre sem recarregar.
    const aoClicar = (ev: MouseEvent) => {
      const a = (ev.target as Element | null)?.closest?.("a[href*='#d-']");
      if (!(a instanceof HTMLAnchorElement)) return;
      const url = new URL(a.href);
      if (url.pathname !== location.pathname) return;
      if (abrir(decodeURIComponent(url.hash.slice(1)))) {
        ev.preventDefault();
        history.replaceState(history.state, "", url.hash);
      }
    };
    document.addEventListener("click", aoClicar, true);
    return () => document.removeEventListener("click", aoClicar, true);
  }, []);
  return null;
}

// ---------- Links oficiais ----------

/** Ícone que abre o site da etapa numa nova aba. Só renderiza links que passam na validação. */
function LinkExterno({ link }: { link: string | null }) {
  const seguro = normalizarLink(link);
  if (!seguro) return null;
  return (
    <a
      href={seguro}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={`Abrir ${dominio(seguro)}`}
      aria-label={`Abrir site: ${dominio(seguro)}`}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-texto-3 transition-colors hover:bg-superficie-2 hover:text-primaria"
    >
      <ExternalLink size={16} aria-hidden />
    </a>
  );
}

/** Site oficial do concurso, com o domínio à vista (o aluno vê para onde vai) e opção de trocar. */
export function SiteOficial({ concursoId, link }: { concursoId: string; link: string | null }) {
  const seguro = normalizarLink(link);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(seguro ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  if (editando) {
    return (
      <form
        className="grupo mt-3 flex flex-col gap-2.5 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          iniciar(async () => {
            const r = await atualizarLinkConcurso(concursoId, valor);
            if (r.ok) setEditando(false);
            else setErro(r.erro);
          });
        }}
      >
        <label className="rotulo" htmlFor="site-oficial">Site oficial do concurso</label>
        <input
          id="site-oficial"
          className="campo"
          type="url"
          inputMode="url"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value);
            setErro(null);
          }}
          placeholder="https://www.banca.org.br/concurso"
          autoFocus
        />
        <p className="text-[13px] leading-snug text-texto-2">
          Quando a banca abrir a página própria do concurso, cole o endereço aqui. Os lembretes das datas passam a abrir ela.
        </p>
        {erro && <p className="text-[15px] text-vermelho">{erro}</p>}
        <div className="flex gap-2">
          <span className="flex-1" />
          <button type="button" className="btn btn-cinza btn-pequeno" onClick={() => setEditando(false)}>
            Cancelar
          </button>
          <button className="btn btn-primario btn-pequeno" disabled={pendente}>
            Salvar
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[14px]">
      <Globe size={15} className="text-texto-3" aria-hidden />
      {seguro ? (
        <a href={seguro} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-primaria hover:underline">
          Site oficial: {dominio(seguro)}
          <ExternalLink size={13} className="ml-1 inline -translate-y-px" aria-hidden />
        </a>
      ) : (
        <span className="text-texto-2">Sem site oficial</span>
      )}
      <button className="text-texto-2 hover:text-primaria" onClick={() => setEditando(true)}>
        {seguro ? "Trocar" : "Adicionar"}
      </button>
    </div>
  );
}

function FormEvento({ concursoId, evento, hoje, onFechar }: { concursoId: string; evento?: Evento; hoje: string; onFechar: () => void }) {
  const [titulo, setTitulo] = useState(evento?.titulo ?? "");
  const [tipo, setTipo] = useState<TipoEvento>(evento?.tipo ?? "outro");
  const [data, setData] = useState(evento?.data ?? "");
  const [lembrar, setLembrar] = useState<number[]>(evento?.lembrar_dias ?? lembretesPadrao("outro"));
  const [link, setLink] = useState(evento?.link ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  return (
    <form
      className="my-1 flex flex-col gap-3 rounded-xl border border-borda bg-superficie-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await salvarEvento(concursoId, { titulo, tipo, data, lembrar_dias: lembrar, link }, evento?.id);
          if (r.ok) onFechar();
          else setErro(r.erro);
        });
      }}
    >
      <input
        className="campo"
        placeholder="Ex.: Fim das inscrições"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        aria-label="Nome da data"
        autoFocus
      />
      <div className="grid grid-cols-2 gap-2">
        <input type="date" className="campo" value={data} onChange={(e) => setData(e.target.value)} aria-label="Data" required />
        <select
          className="campo"
          value={tipo}
          aria-label="Tipo"
          onChange={(e) => {
            const t = e.target.value as TipoEvento;
            setTipo(t);
            if (!evento) setLembrar(lembretesPadrao(t));
          }}
        >
          {TIPOS.map((t) => (
            <option key={t} value={t}>
              {TIPOS_EVENTO[t].rotulo}
            </option>
          ))}
        </select>
      </div>
      <div>
        <span className="rotulo">Avisar</span>
        <Antecedencias valor={lembrar} onChange={setLembrar} dataEvento={data || undefined} hoje={hoje} />
      </div>
      <input
        className="campo"
        type="url"
        inputMode="url"
        placeholder="Link desta etapa (opcional)"
        value={link}
        onChange={(e) => setLink(e.target.value)}
        aria-label="Link desta etapa (opcional). Sem link, vale o site oficial do concurso."
      />
      {erro && <p className="text-[15px] text-vermelho">{erro}</p>}
      <div className="flex gap-2">
        {evento && (
          <button
            type="button"
            className="btn btn-perigo btn-pequeno"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                await excluirEvento(evento.id);
                onFechar();
              })
            }
          >
            Excluir
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className="btn btn-cinza btn-pequeno" onClick={onFechar}>
          Cancelar
        </button>
        <button className="btn btn-primario btn-pequeno" disabled={pendente || !titulo.trim() || !data}>
          Salvar
        </button>
      </div>
    </form>
  );
}
