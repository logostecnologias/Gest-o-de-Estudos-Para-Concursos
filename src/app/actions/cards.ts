"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { contextoDoTopico } from "@/lib/contexto";
import { deCardFSRS, paraCardFSRS, scheduler, type EstadoFSRS, type Grade } from "@/lib/fsrs";
import { gerarJSON, mensagemDeErro } from "@/lib/llm";
import { CardsSchema, PROMPT_CARDS, promptCardsErro, promptCardsTopico } from "@/lib/llm/prompts";
import { MOTIVOS_ERRO } from "@/lib/tipos";
import type { Resultado } from "./concurso";

export async function gerarCardsTopico(
  topicoId: string,
  quantidade: number,
  material?: string,
): Promise<Resultado<{ criados: number }>> {
  const { supabase } = await requireUser();
  const ctx = await contextoDoTopico(supabase, topicoId);
  if (!ctx) return { ok: false, erro: "Tópico não encontrado" };
  const qtd = Math.min(Math.max(Math.round(quantidade) || 8, 1), 25);
  try {
    const { cards } = await gerarJSON(CardsSchema, PROMPT_CARDS, promptCardsTopico(ctx, qtd, material?.trim()));
    const { error } = await supabase.from("cards").insert(
      cards.map((c) => ({ topico_id: topicoId, tipo: c.tipo, frente: c.frente, verso: c.verso, origem: "ia" })),
    );
    if (error) return { ok: false, erro: error.message };
    revalidatePath("/", "layout");
    return { ok: true, criados: cards.length };
  } catch (e) {
    return { ok: false, erro: mensagemDeErro(e) };
  }
}

const CardManual = z.object({
  topicoId: z.string().uuid(),
  tipo: z.enum(["flashcard", "pergunta"]),
  frente: z.string().trim().min(1, "Preencha a frente"),
  verso: z.string().trim().min(1, "Preencha o verso"),
});

export async function criarCard(dados: z.input<typeof CardManual>): Promise<Resultado<object>> {
  const { supabase } = await requireUser();
  const p = CardManual.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const { error } = await supabase.from("cards").insert({
    topico_id: p.data.topicoId,
    tipo: p.data.tipo,
    frente: p.data.frente,
    verso: p.data.verso,
    origem: "manual",
  });
  if (error) return { ok: false, erro: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function editarCard(id: string, frente: string, verso: string): Promise<Resultado<object>> {
  const { supabase } = await requireUser();
  if (!frente.trim() || !verso.trim()) return { ok: false, erro: "Frente e verso são obrigatórios" };
  const { error } = await supabase.from("cards").update({ frente: frente.trim(), verso: verso.trim() }).eq("id", id);
  if (error) return { ok: false, erro: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function excluirCard(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("cards").delete().eq("id", id);
  revalidatePath("/", "layout");
}

/** Registra a nota de uma revisão. O servidor recalcula o FSRS (fonte da verdade). */
export async function avaliarCard(
  cardId: string,
  grade: number,
  resposta?: string,
): Promise<Resultado<{ due: string }>> {
  const { supabase } = await requireUser();
  if (![1, 2, 3, 4].includes(grade)) return { ok: false, erro: "Nota inválida" };

  const { data: card, error } = await supabase
    .from("cards")
    .select("id, topico_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review")
    .eq("id", cardId)
    .single();
  if (error || !card) return { ok: false, erro: "Card não encontrado" };

  const agora = new Date();
  const { card: novo, log } = scheduler.next(paraCardFSRS(card as EstadoFSRS), agora, grade as Grade);
  const estado = deCardFSRS(novo);

  const { error: e1 } = await supabase.from("cards").update(estado).eq("id", cardId);
  if (e1) return { ok: false, erro: e1.message };

  await supabase.from("review_logs").insert({
    card_id: cardId,
    topico_id: card.topico_id,
    rating: log.rating,
    state: log.state,
    due: log.due.toISOString(),
    stability: log.stability,
    difficulty: log.difficulty,
    elapsed_days: log.elapsed_days,
    last_elapsed_days: log.last_elapsed_days,
    scheduled_days: log.scheduled_days,
    learning_steps: log.learning_steps,
    review: log.review.toISOString(),
    resposta_digitada: resposta?.trim() || null,
  });

  return { ok: true, due: estado.due };
}

/** Atualiza as telas depois de uma sessão de revisão (chamado ao sair/terminar). */
export async function finalizarSessao() {
  await requireUser();
  revalidatePath("/", "layout");
}

// ---------- Erros ----------

const ErroSchema = z.object({
  topicoId: z.string().uuid("Escolha o tópico"),
  fonte: z.string().trim().max(200).optional(),
  enunciado: z.string().trim().max(10_000).optional(),
  minha_resposta: z.string().trim().max(2_000).optional(),
  resposta_correta: z.string().trim().max(5_000).optional(),
  motivo: z.enum(MOTIVOS_ERRO.map((m) => m.valor) as [string, ...string[]]).optional(),
  observacao: z.string().trim().max(2_000).optional(),
  gerarComIA: z.boolean().default(true),
});

export async function registrarErro(
  dados: z.input<typeof ErroSchema>,
): Promise<Resultado<{ cards: number; aviso?: string }>> {
  const { supabase } = await requireUser();
  const p = ErroSchema.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const d = p.data;

  const { data: erro, error } = await supabase
    .from("erros")
    .insert({
      topico_id: d.topicoId,
      fonte: d.fonte || null,
      enunciado: d.enunciado || null,
      minha_resposta: d.minha_resposta || null,
      resposta_correta: d.resposta_correta || null,
      motivo: d.motivo || null,
      observacao: d.observacao || null,
    })
    .select("id")
    .single();
  if (error || !erro) return { ok: false, erro: error?.message ?? "Falha ao salvar" };

  const novos: { topico_id: string; erro_id: string; tipo: string; frente: string; verso: string; origem: string }[] = [];

  // Card da própria questão: refazer a questão é recuperação ativa.
  if (d.enunciado && d.resposta_correta) {
    novos.push({
      topico_id: d.topicoId,
      erro_id: erro.id,
      tipo: "pergunta",
      frente: d.enunciado,
      verso: [`Resposta: ${d.resposta_correta}`, d.observacao].filter(Boolean).join("\n\n"),
      origem: "erro",
    });
  }

  let aviso: string | undefined;
  if (d.gerarComIA) {
    try {
      const ctx = await contextoDoTopico(supabase, d.topicoId);
      if (ctx) {
        const { cards } = await gerarJSON(CardsSchema, PROMPT_CARDS, promptCardsErro(ctx, d));
        for (const c of cards.slice(0, 4)) {
          novos.push({ topico_id: d.topicoId, erro_id: erro.id, tipo: c.tipo, frente: c.frente, verso: c.verso, origem: "erro" });
        }
      }
    } catch (e) {
      aviso = `Erro salvo, mas a IA falhou: ${mensagemDeErro(e)}`;
    }
  }

  if (novos.length) {
    const { error: e2 } = await supabase.from("cards").insert(novos);
    if (e2) return { ok: false, erro: e2.message };
  }
  revalidatePath("/", "layout");
  return { ok: true, cards: novos.length, aviso };
}

export async function excluirErro(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("erros").delete().eq("id", id);
  revalidatePath("/", "layout");
}
