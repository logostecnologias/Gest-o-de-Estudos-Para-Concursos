"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { registrarErro } from "@/app/actions/cards";
import { MOTIVOS_ERRO, type Erro } from "@/lib/tipos";
import { Interruptor } from "@/components/interruptor";

export type GrupoTopicos = { disciplina: string; topicos: { id: string; nome: string }[] };

export function FormErro({ grupos, topicoInicial }: { grupos: GrupoTopicos[]; topicoInicial: string }) {
  const [topicoId, setTopicoId] = useState(topicoInicial);
  const [fonte, setFonte] = useState("");
  const [enunciado, setEnunciado] = useState("");
  const [minha, setMinha] = useState("");
  const [correta, setCorreta] = useState("");
  const [motivo, setMotivo] = useState<NonNullable<Erro["motivo"]> | "">("");
  const [observacao, setObservacao] = useState("");
  const [gerarComIA, setGerarComIA] = useState(true);
  const [resultado, setResultado] = useState<{ cards: number; aviso?: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function limpar() {
    setEnunciado("");
    setMinha("");
    setCorreta("");
    setMotivo("");
    setObservacao("");
    setResultado(null);
  }

  if (resultado) {
    return (
      <div className="grupo entrar flex flex-col items-center px-6 py-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-verde text-white">
          <Check size={30} strokeWidth={3} aria-hidden />
        </span>
        <p className="mt-4 text-[20px] font-semibold tracking-tight">Erro registrado</p>
        <p className="mt-1.5 max-w-xs text-[15px] text-texto-2">
          {resultado.cards
            ? `${resultado.cards} ${resultado.cards === 1 ? "card criado" : "cards criados"} sobre esse ponto. Eles entram na sua próxima revisão.`
            : "Nenhum card criado. Cole o enunciado e a resposta correta da próxima vez para virar revisão."}
        </p>
        {resultado.aviso && <p className="mt-3 text-[13px] text-laranja">{resultado.aviso}</p>}
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
          <button className="btn btn-primario" onClick={limpar}>Registrar outro erro</button>
          <Link href={`/topicos/${topicoId}`} className="btn btn-cinza">Ver o tópico</Link>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        iniciar(async () => {
          const r = await registrarErro({
            topicoId,
            fonte: fonte || undefined,
            enunciado: enunciado || undefined,
            minha_resposta: minha || undefined,
            resposta_correta: correta || undefined,
            motivo: motivo || undefined,
            observacao: observacao || undefined,
            gerarComIA,
          });
          if (r.ok) setResultado({ cards: r.cards, aviso: r.aviso });
          else setErro(r.erro);
        });
      }}
    >
      <label className="block">
        <span className="rotulo">Assunto da questão</span>
        <select className="campo" value={topicoId} onChange={(e) => setTopicoId(e.target.value)} required>
          <option value="">Escolha o tópico do edital</option>
          {grupos.map((g) => (
            <optgroup key={g.disciplina} label={g.disciplina}>
              {g.topicos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome.length > 90 ? `${t.nome.slice(0, 90)}…` : t.nome}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="rotulo">Enunciado</span>
        <textarea
          className="campo min-h-32!"
          placeholder="Cole a questão com as alternativas"
          value={enunciado}
          onChange={(e) => setEnunciado(e.target.value)}
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="rotulo">Você marcou</span>
          <input className="campo" placeholder="Ex.: C" value={minha} onChange={(e) => setMinha(e.target.value)} />
        </label>
        <label className="block">
          <span className="rotulo">Correta</span>
          <input className="campo" placeholder="Ex.: B" value={correta} onChange={(e) => setCorreta(e.target.value)} />
        </label>
      </div>

      <fieldset>
        <legend className="rotulo">Por que errou?</legend>
        <div className="flex flex-wrap gap-1.5">
          {MOTIVOS_ERRO.map((m) => (
            <button
              key={m.valor}
              type="button"
              aria-pressed={motivo === m.valor}
              onClick={() => setMotivo(motivo === m.valor ? "" : m.valor)}
              className={`min-h-9 rounded-full px-3.5 text-[15px] font-medium transition-colors ${
                motivo === m.valor ? "bg-primaria text-white" : "bg-preenchimento text-texto"
              }`}
            >
              {m.rotulo}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="rotulo">O que você aprendeu com o erro (opcional)</span>
        <textarea
          className="campo min-h-20!"
          placeholder="Ex.: a competência é do órgão executivo de trânsito do município, não do estado"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
        />
      </label>

      <label className="block">
        <span className="rotulo">Onde estava a questão (opcional)</span>
        <input className="campo" placeholder="Ex.: QConcursos, FGV 2024" value={fonte} onChange={(e) => setFonte(e.target.value)} />
      </label>

      <div className="grupo">
        <label className="linha cursor-pointer">
          <span className="flex-1">
            <span className="block">Criar cards com IA</span>
            <span className="block text-[13px] text-texto-2">Cards sobre o conceito que faltou, não só a questão</span>
          </span>
          <Interruptor ligado={gerarComIA} onChange={setGerarComIA} />
        </label>
      </div>

      {erro && <p role="alert" className="px-1 text-[15px] text-vermelho">{erro}</p>}

      <button className="btn btn-primario w-full" disabled={pendente || !topicoId}>
        {pendente && <Loader2 size={20} className="animate-spin" />}
        {pendente ? (gerarComIA ? "Criando cards…" : "Salvando…") : "Registrar erro"}
      </button>
    </form>
  );
}
