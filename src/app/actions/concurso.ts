"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { TIPOS, type TipoEvento } from "@/lib/eventos";
import { linkDoEdital, linksDoTexto, normalizarLink } from "@/lib/links";
import { falhaIA, gerarJSON } from "@/lib/llm";
import {
  ArvoreSchema,
  InfoEditalSchema,
  PROMPT_INFO_EDITAL,
  promptArvore,
  promptSecoes,
  SecoesSchema,
  PesosSchema,
  promptPesos,
  type Bloco,
  type Arvore,
  type InfoEdital,
} from "@/lib/llm/prompts";

// `esperar`: a IA está no limite por minuto; o aparelho espera esses segundos e tenta de novo.
export type Resultado<T> = ({ ok: true } & T) | { ok: false; erro: string; esperar?: number };

export async function extrairInfoEdital(texto: string): Promise<Resultado<{ info: InfoEdital }>> {
  await requireUser();
  try {
    const entrada = texto.slice(0, 16_000);
    const bruto = await gerarJSON(InfoEditalSchema, PROMPT_INFO_EDITAL, entrada);
    // Trava: link da IA só vale se estiver escrito no edital. Sem site válido, usa o mais citado no texto.
    // E se a IA escolheu um site pouco citado (ex.: o da prefeitura) e outro domina o edital (o da banca), fica o dominante.
    // Contagem do edital inteiro: vem na lista "[Sites citados no edital]" ("https://… (23x)").
    const vezes = new Map(linksDoTexto(entrada).map((l) => [l.link, 0]));
    for (const m of entrada.matchAll(/^(https?:\/\/\S+) \((\d+)x\)$/gm)) {
      const l = linkDoEdital(m[1], entrada);
      if (l) vezes.set(l, Number(m[2]));
    }
    const citados = [...vezes.entries()].sort((a, b) => b[1] - a[1]);
    const daIA = linkDoEdital(bruto.site, entrada);
    const site = daIA && (vezes.get(daIA) ?? 0) * 3 >= (citados[0]?.[1] ?? 0) ? daIA : (citados[0]?.[0] ?? null);
    const info: InfoEdital = {
      ...bruto,
      site,
      eventos: bruto.eventos.map((e) => {
        const link = linkDoEdital(e.link, entrada);
        return { ...e, link: link && link !== site ? link : null };
      }),
    };
    return { ok: true, info };
  } catch (e) {
    return falhaIA(e);
  }
}

/** Classifica os títulos do conteúdo programático (comum / meu cargo / outro cargo). */
export async function classificarSecoes(
  titulos: { linha: number; texto: string }[],
  cargo: string,
): Promise<Resultado<{ marcas: z.infer<typeof SecoesSchema> }>> {
  await requireUser();
  if (!cargo.trim() || !titulos.length) return { ok: false, erro: "Sem cargo ou sem títulos." };
  const lista = titulos
    .slice(0, 400)
    .map((t) => `${t.linha}: ${t.texto.slice(0, 140)}`)
    .join("\n");
  try {
    const marcas = await gerarJSON(SecoesSchema, promptSecoes(cargo), lista);
    // Só aceita números de linha que foram enviados.
    const validas = new Set(titulos.map((t) => t.linha));
    const filtrar = (xs: number[]) => xs.filter((x) => validas.has(x));
    return {
      ok: true,
      marcas: { comum: filtrar(marcas.comum), meu_cargo: filtrar(marcas.meu_cargo), outro_cargo: filtrar(marcas.outro_cargo) },
    };
  } catch (e) {
    return falhaIA(e);
  }
}

/** Lê a tabela de provas: blocos do cargo com nº de questões e peso. */
export async function extrairPesos(trecho: string, cargo: string): Promise<Resultado<{ blocos: Bloco[] }>> {
  await requireUser();
  if (!trecho.trim() || !cargo.trim()) return { ok: false, erro: "Sem tabela ou sem cargo." };
  try {
    const r = await gerarJSON(PesosSchema, promptPesos(cargo), trecho.slice(0, 10_000));
    return { ok: true, blocos: r.blocos };
  } catch (e) {
    return falhaIA(e);
  }
}

export async function estruturarTrecho(
  texto: string,
  cargo: string,
  blocos: string[] = [],
  continuaDe?: string,
): Promise<Resultado<{ arvore: Arvore }>> {
  await requireUser();
  if (texto.length > 20_000) return { ok: false, erro: "Trecho grande demais." };
  try {
    const arvore = await gerarJSON(ArvoreSchema, promptArvore(cargo, blocos.slice(0, 20), continuaDe?.slice(0, 200)), texto);
    return { ok: true, arvore };
  } catch (e) {
    return falhaIA(e);
  }
}

// Link digitado pelo aluno ou vindo do assistente: vazio vira null; inválido é recusado com mensagem clara.
const LinkInput = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v?.trim()) return null;
    const n = normalizarLink(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Link inválido. Use o endereço completo do site, como https://www.banca.org.br" });
      return z.NEVER;
    }
    return n;
  });

const NovoConcursoSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome do concurso"),
  cargo: z.string().trim().nullish(),
  banca: z.string().trim().nullish(),
  link: LinkInput,
  data_prova: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish()
    .or(z.literal("").transform(() => null)),
  disciplinas: z
    .array(
      z.object({
        nome: z.string().trim().min(1),
        peso: z.coerce.number().min(0).max(100).default(1),
        topicos: z.array(z.string().trim().min(1)),
      }),
    )
    // Pode ser vazio: seleção só por títulos/experiência não tem matérias (o concurso guarda as datas).
    .default([]),
  eventos: z.array(z.lazy(() => EventoInput)).default([]),
});

const EventoInput = z.object({
  titulo: z.string().trim().min(1, "Dê um nome à data"),
  tipo: z.enum(TIPOS as [TipoEvento, ...TipoEvento[]]).default("outro"),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  lembrar_dias: z.array(z.number().int().min(0).max(365)).max(10).default([1, 0]),
  origem: z.enum(["edital", "manual"]).default("manual"),
  link: LinkInput,
});

export async function salvarConcurso(
  dados: z.input<typeof NovoConcursoSchema>,
): Promise<Resultado<{ id: string }>> {
  const { supabase } = await requireUser();
  const parsed = NovoConcursoSchema.safeParse(dados);
  if (!parsed.success) return { ok: false, erro: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const d = parsed.data;

  const { data: concurso, error } = await supabase
    .from("concursos")
    .insert({ nome: d.nome, cargo: d.cargo || null, banca: d.banca || null, data_prova: d.data_prova || null, link: d.link })
    .select("id")
    .single();
  if (error || !concurso) return { ok: false, erro: error?.message ?? "Falha ao salvar" };

  const { data: discs, error: e2 } = await supabase
    .from("disciplinas")
    .insert(d.disciplinas.map((x, i) => ({ concurso_id: concurso.id, nome: x.nome, peso: x.peso, ordem: i })))
    .select("id, ordem");
  if (e2 || !discs) return { ok: false, erro: e2?.message ?? "Falha ao salvar disciplinas" };

  const idPorOrdem = new Map(discs.map((x) => [x.ordem as number, x.id as string]));
  const topicos = d.disciplinas.flatMap((x, i) =>
    x.topicos.map((nome, j) => ({ disciplina_id: idPorOrdem.get(i)!, nome, ordem: j })),
  );
  if (topicos.length) {
    const { error: e3 } = await supabase.from("topicos").insert(topicos);
    if (e3) return { ok: false, erro: e3.message };
  }

  if (d.eventos.length) {
    const { error: e4 } = await supabase
      .from("eventos")
      .insert(d.eventos.map((ev) => ({ ...ev, concurso_id: concurso.id, lembrar_dias: unicos(ev.lembrar_dias) })));
    if (e4) return { ok: false, erro: e4.message };
  }

  revalidatePath("/", "layout");
  return { ok: true, id: concurso.id as string };
}

const unicos = (xs: number[]) => [...new Set(xs)].sort((a, b) => b - a);

// ---------- Datas do edital ----------

export async function salvarEvento(
  concursoId: string,
  dados: z.input<typeof EventoInput>,
  id?: string,
): Promise<Resultado<object>> {
  const { supabase } = await requireUser();
  const p = EventoInput.safeParse(dados);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const linha = { ...p.data, lembrar_dias: unicos(p.data.lembrar_dias) };
  const { error } = id
    ? // mudou data ou antecedências: volta a avisar
      await supabase.from("eventos").update({ ...linha, origem: undefined, avisos_enviados: [] }).eq("id", id)
    : await supabase.from("eventos").insert({ ...linha, concurso_id: concursoId });
  if (error) return { ok: false, erro: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function excluirEvento(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("eventos").delete().eq("id", id);
  revalidatePath("/", "layout");
}

export async function excluirConcurso(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("concursos").delete().eq("id", id);
  revalidatePath("/", "layout");
}

export async function marcarEstudado(topicoId: string, estudado: boolean) {
  const { supabase } = await requireUser();
  await supabase
    .from("topicos")
    .update(
      estudado
        ? { status: "estudado", estudado_em: new Date().toISOString() }
        : { status: "pendente", estudado_em: null },
    )
    .eq("id", topicoId);
  revalidatePath("/", "layout");
}

export async function adicionarTopico(disciplinaId: string, nome: string) {
  const { supabase } = await requireUser();
  const n = nome.trim();
  if (!n) return;
  const { data } = await supabase
    .from("topicos")
    .select("ordem")
    .eq("disciplina_id", disciplinaId)
    .order("ordem", { ascending: false })
    .limit(1);
  const ordem = ((data?.[0]?.ordem as number | undefined) ?? -1) + 1;
  await supabase.from("topicos").insert({ disciplina_id: disciplinaId, nome: n, ordem });
  revalidatePath("/", "layout");
}

export async function excluirTopico(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("topicos").delete().eq("id", id);
  revalidatePath("/", "layout");
}

/** Troca o site oficial do concurso (ex.: quando a banca abre a página própria do concurso). */
export async function atualizarLinkConcurso(concursoId: string, link: string): Promise<Resultado<object>> {
  const { supabase } = await requireUser();
  const p = LinkInput.safeParse(link);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Link inválido" };
  const { error } = await supabase.from("concursos").update({ link: p.data }).eq("id", concursoId);
  if (error) return { ok: false, erro: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function atualizarPeso(disciplinaId: string, peso: number) {
  const { supabase } = await requireUser();
  if (!Number.isFinite(peso) || peso < 0 || peso > 100) return;
  await supabase.from("disciplinas").update({ peso }).eq("id", disciplinaId);
  revalidatePath("/", "layout");
}
