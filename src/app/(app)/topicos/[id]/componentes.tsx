"use client";

import { useState, useTransition } from "react";
import { Check, ChevronDown, Loader2, Plus, Sparkles } from "lucide-react";
import { marcarEstudado } from "@/app/actions/concurso";
import { criarCard, editarCard, excluirCard, gerarCardsTopico } from "@/app/actions/cards";
import type { CardRow } from "@/lib/tipos";
import { BotaoConfirmar } from "@/components/confirmar";

export function BotaoEstudado({ topicoId, estudado }: { topicoId: string; estudado: boolean }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      className={`btn w-full ${estudado ? "btn-cinza text-verde!" : "btn-primario"}`}
      disabled={pendente}
      onClick={() => iniciar(() => marcarEstudado(topicoId, !estudado))}
    >
      {pendente ? <Loader2 size={20} className="animate-spin" /> : <Check size={20} strokeWidth={2.5} aria-hidden />}
      {estudado ? "Estudado" : "Marcar como estudado"}
    </button>
  );
}

const QUANTIDADES = [5, 10, 15];

export function GerarCards({ topicoId }: { topicoId: string }) {
  const [qtd, setQtd] = useState(10);
  const [material, setMaterial] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  return (
    <div className="grupo space-y-4 p-4">
      <div>
        <span className="rotulo">Material de apoio (opcional)</span>
        <textarea
          className="campo"
          placeholder="Cole o trecho da lei, do PDF do curso ou do seu resumo. Com material, os cards ficam fiéis ao texto."
          value={material}
          onChange={(e) => setMaterial(e.target.value)}
        />
      </div>
      <div className="flex items-center gap-3">
        <div className="segmentado flex-1" role="group" aria-label="Quantidade de cards">
          {QUANTIDADES.map((q) => (
            <button key={q} type="button" aria-pressed={qtd === q} onClick={() => setQtd(q)}>
              {q} cards
            </button>
          ))}
        </div>
      </div>
      <button
        className="btn btn-primario w-full"
        disabled={pendente}
        onClick={() => {
          setMsg(null);
          iniciar(async () => {
            const r = await gerarCardsTopico(topicoId, qtd, material);
            setMsg(r.ok ? { ok: true, texto: `${r.criados} cards criados. Eles já estão na sua revisão.` } : { ok: false, texto: r.erro });
            if (r.ok) setMaterial("");
          });
        }}
      >
        {pendente ? <Loader2 size={20} className="animate-spin" /> : <Sparkles size={19} aria-hidden />}
        {pendente ? "Gerando…" : "Gerar cards"}
      </button>
      {msg && (
        <p role="status" className={`text-[15px] ${msg.ok ? "text-verde" : "text-vermelho"}`}>
          {msg.texto}
        </p>
      )}
      <p className="text-[13px] text-texto-2">A IA pode errar. Confira os cards e corrija o que estiver errado.</p>
    </div>
  );
}

const ORIGEM: Record<CardRow["origem"], string> = { ia: "IA", manual: "Seu", erro: "Do erro" };

export function CardItem({ card }: { card: CardRow }) {
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState(false);
  const [frente, setFrente] = useState(card.frente);
  const [verso, setVerso] = useState(card.verso);
  const [pendente, iniciar] = useTransition();

  if (editando) {
    return (
      <div className="linha flex-col items-stretch! gap-2 bg-superficie-2">
        <textarea className="campo min-h-20!" value={frente} onChange={(e) => setFrente(e.target.value)} aria-label="Frente" />
        <textarea className="campo min-h-20!" value={verso} onChange={(e) => setVerso(e.target.value)} aria-label="Verso" />
        <div className="flex gap-2">
          <BotaoConfirmar
            className="btn btn-perigo btn-pequeno"
            disabled={pendente}
            titulo="Excluir este card?"
            texto="Ele sai da revisão e não volta mais. Não dá para desfazer."
            rotuloConfirmar="Excluir card"
            onConfirmar={() => iniciar(() => excluirCard(card.id))}
          >
            Excluir
          </BotaoConfirmar>
          <span className="flex-1" />
          <button className="btn btn-cinza btn-pequeno" onClick={() => setEditando(false)}>Cancelar</button>
          <button
            className="btn btn-primario btn-pequeno"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                const r = await editarCard(card.id, frente, verso);
                if (r.ok) setEditando(false);
              })
            }
          >
            Salvar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="linha flex-col items-stretch! gap-1.5!">
      <button className="flex w-full items-start gap-2 text-left" onClick={() => setAberto(!aberto)} aria-expanded={aberto}>
        <span className="flex-1 text-[15px] leading-snug">{card.frente}</span>
        <ChevronDown size={18} className={`mt-0.5 shrink-0 text-texto-3 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {aberto && (
        <>
          <p className="whitespace-pre-line text-[15px] leading-snug text-texto-2">{card.verso}</p>
          <div className="flex items-center gap-2 pt-1">
            <span className="chip text-[12px]!">{card.tipo === "pergunta" ? "Pergunta" : "Flashcard"}</span>
            <span className="chip text-[12px]!">{ORIGEM[card.origem]}</span>
            <span className="flex-1" />
            <button className="btn-texto min-h-8! text-[15px]" onClick={() => setEditando(true)}>Editar</button>
          </div>
        </>
      )}
    </div>
  );
}

export function NovoCard({ topicoId }: { topicoId: string }) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<"flashcard" | "pergunta">("flashcard");
  const [frente, setFrente] = useState("");
  const [verso, setVerso] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  if (!aberto) {
    return (
      <button className="linha linha-toque w-full text-left text-primaria" onClick={() => setAberto(true)}>
        <Plus size={18} aria-hidden /> Escrever card
      </button>
    );
  }
  return (
    <form
      className="linha flex-col items-stretch! gap-2 bg-superficie-2 py-4!"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await criarCard({ topicoId, tipo, frente, verso });
          if (r.ok) {
            setFrente("");
            setVerso("");
            setErro(null);
          } else setErro(r.erro);
        });
      }}
    >
      <div className="segmentado" role="group" aria-label="Tipo">
        <button type="button" aria-pressed={tipo === "flashcard"} onClick={() => setTipo("flashcard")}>Flashcard</button>
        <button type="button" aria-pressed={tipo === "pergunta"} onClick={() => setTipo("pergunta")}>Pergunta</button>
      </div>
      <textarea
        className="campo min-h-20!"
        placeholder={tipo === "flashcard" ? "Frente: o que você quer lembrar" : "Pergunta para responder com suas palavras"}
        value={frente}
        onChange={(e) => setFrente(e.target.value)}
        autoFocus
      />
      <textarea className="campo min-h-20!" placeholder="Verso: a resposta" value={verso} onChange={(e) => setVerso(e.target.value)} />
      {erro && <p className="text-[15px] text-vermelho">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-cinza btn-pequeno" onClick={() => setAberto(false)}>Fechar</button>
        <button className="btn btn-primario btn-pequeno" disabled={pendente || !frente.trim() || !verso.trim()}>Salvar card</button>
      </div>
    </form>
  );
}
