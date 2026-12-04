"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { avaliarCard, finalizarSessao } from "@/app/actions/cards";
import {
  deCardFSRS,
  formatarIntervalo,
  NOTAS,
  paraCardFSRS,
  scheduler,
  type EstadoFSRS,
  type Grade,
} from "@/lib/fsrs";

export type CardSessao = {
  id: string;
  tipo: "flashcard" | "pergunta";
  frente: string;
  verso: string;
  topico: string;
  disciplina: string;
  estado: EstadoFSRS;
};

// Card que volta em até 20 minutos reaparece ainda nesta sessão.
const REPETIR_NA_SESSAO_MS = 20 * 60_000;

export function Sessao({ cardsIniciais }: { cardsIniciais: CardSessao[] }) {
  const [fila, setFila] = useState(cardsIniciais);
  const [virado, setVirado] = useState(false);
  const [resposta, setResposta] = useState("");
  const [feitos, setFeitos] = useState(0);
  const [acertos, setAcertos] = useState(0);
  const [falhas, setFalhas] = useState(0);
  const totalUnicos = cardsIniciais.length;
  const finalizou = useRef(false);

  const atual = fila[0];

  const previa = useMemo(() => {
    if (!atual || !virado) return null;
    const agora = new Date();
    const r = scheduler.repeat(paraCardFSRS(atual.estado), agora);
    return Object.fromEntries(NOTAS.map(({ grade }) => [grade, formatarIntervalo(agora, r[grade].card.due)])) as Record<
      Grade,
      string
    >;
  }, [atual, virado]);

  const avaliar = useCallback(
    (grade: Grade) => {
      if (!atual || !virado) return;
      const agora = new Date();
      const { card: novo } = scheduler.next(paraCardFSRS(atual.estado), agora, grade);
      const digitada = resposta;

      avaliarCard(atual.id, grade, digitada).then((r) => {
        if (!r.ok) setFalhas((f) => f + 1);
      }).catch(() => setFalhas((f) => f + 1));

      setFeitos((n) => n + 1);
      if (grade > 1) setAcertos((n) => n + 1);
      setFila((f) => {
        const resto = f.slice(1);
        return novo.due.getTime() - agora.getTime() <= REPETIR_NA_SESSAO_MS
          ? [...resto, { ...atual, estado: deCardFSRS(novo) }]
          : resto;
      });
      setVirado(false);
      setResposta("");
    },
    [atual, virado, resposta],
  );

  // Atalhos: espaço vira, 1 a 4 avaliam.
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.target instanceof HTMLTextAreaElement) return;
      if (e.key === " " && !virado) {
        e.preventDefault();
        setVirado(true);
      } else if (virado && ["1", "2", "3", "4"].includes(e.key)) {
        avaliar(Number(e.key) as Grade);
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [virado, avaliar]);

  useEffect(() => {
    if (!atual && !finalizou.current) {
      finalizou.current = true;
      finalizarSessao();
    }
  }, [atual]);

  if (!atual) {
    const taxa = feitos ? Math.round((acertos / feitos) * 100) : 0;
    return (
      <div className="entrar flex min-h-[70dvh] flex-col justify-center text-center">
        <h1 className="titulo-grande">Revisão concluída</h1>
        <p className="mx-auto mt-3 max-w-xs text-[16px] text-texto-2">
          {totalUnicos} {totalUnicos === 1 ? "card revisado" : "cards revisados"}, {taxa}% de acerto nas respostas.
        </p>
        {falhas > 0 && (
          <p className="mt-2 text-[15px] text-vermelho">
            {falhas} {falhas === 1 ? "avaliação não foi salva" : "avaliações não foram salvas"}. Verifique sua conexão.
          </p>
        )}
        <div className="mx-auto mt-8 flex w-full max-w-xs flex-col gap-2.5">
          <Link href="/" className="btn btn-primario">Voltar para Hoje</Link>
          <Link href="/erros/novo" className="btn btn-cinza">Registrar erro de questão</Link>
        </div>
      </div>
    );
  }

  const restantes = fila.length;
  const progresso = totalUnicos ? Math.min(1, feitos / (feitos + restantes)) : 0;

  return (
    <div className="flex flex-col">
      {/* Barra superior */}
      <div className="mb-5 flex items-center gap-3">
        <Link
          href="/"
          onClick={() => finalizarSessao()}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-preenchimento text-texto-2"
          aria-label="Encerrar revisão"
        >
          <X size={18} />
        </Link>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-preenchimento">
          <div className="h-full rounded-full bg-primaria transition-[width] duration-300" style={{ width: `${progresso * 100}%` }} />
        </div>
        <span className="w-10 text-right text-[15px] text-texto-2 tabular-nums">{restantes}</span>
      </div>

      {/* Card */}
      <div className="virar-cena">
        <div className="virar-card h-full" data-virado={virado} key={`${atual.id}-${feitos}`}>
          <div
            className="virar-face grupo flex min-h-[56dvh] cursor-pointer flex-col p-6"
            onClick={() => atual.tipo === "flashcard" && setVirado(true)}
            aria-hidden={virado}
          >
            <Contexto card={atual} />
            <div className="flex flex-1 flex-col justify-center py-6">
              <p className="text-[21px] leading-[1.4] font-medium tracking-[-0.015em] whitespace-pre-line text-balance">
                {atual.frente}
              </p>
            </div>
            {atual.tipo === "pergunta" ? (
              <div onClick={(e) => e.stopPropagation()}>
                <textarea
                  className="campo min-h-24!"
                  placeholder="Responda com suas palavras antes de ver a resposta"
                  value={resposta}
                  onChange={(e) => setResposta(e.target.value)}
                  aria-label="Sua resposta"
                />
              </div>
            ) : (
              <p className="text-center text-[13px] text-texto-3">Toque para ver a resposta</p>
            )}
          </div>

          <div className="virar-face virar-verso grupo flex min-h-[56dvh] flex-col p-6" aria-hidden={!virado}>
            <Contexto card={atual} />
            <p className="mt-4 text-[15px] leading-snug whitespace-pre-line text-texto-2">{atual.frente}</p>
            <div className="my-4 border-t border-separador" />
            <p className="text-[18px] leading-normal whitespace-pre-line">{atual.verso}</p>
            {resposta.trim() && (
              <div className="mt-5 rounded-[14px] bg-preenchimento p-3.5">
                <p className="text-[13px] font-medium text-texto-2">Sua resposta</p>
                <p className="mt-1 text-[15px] whitespace-pre-line">{resposta}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ações */}
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+84px)] mt-5 lg:bottom-6">
        {virado ? (
          <div className="grid grid-cols-4 gap-2">
            {NOTAS.map(({ grade, rotulo, cor }, i) => (
              <button
                key={grade}
                onClick={() => avaliar(grade)}
                className="btn btn-cinza min-h-16! flex-col gap-0.5! px-1!"
                aria-keyshortcuts={String(i + 1)}
              >
                <span className={`text-[15px] font-semibold ${cor}`}>{rotulo}</span>
                <span className="text-[12px] font-normal text-texto-2">{previa?.[grade]}</span>
              </button>
            ))}
          </div>
        ) : (
          <button className="btn btn-primario w-full" onClick={() => setVirado(true)} aria-keyshortcuts="Space">
            Mostrar resposta
          </button>
        )}
      </div>
    </div>
  );
}

function Contexto({ card }: { card: CardSessao }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="chip text-[12px]!">{card.disciplina}</span>
      <span className="truncate text-[13px] text-texto-2">{card.topico}</span>
      {card.estado.state === 0 && <span className="chip bg-primaria-suave! text-[12px]! text-primaria!">Novo</span>}
    </div>
  );
}
