import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

type Linha = {
  id: string;
  nome: string;
  disciplinas: { nome: string; concursos: { nome: string; cargo: string | null; banca: string | null } };
};

/** Contexto de um tópico (disciplina e concurso) para montar os prompts. */
export async function contextoDoTopico(supabase: SupabaseClient, topicoId: string) {
  const { data } = await supabase
    .from("topicos")
    .select("id, nome, disciplinas!inner(nome, concursos!inner(nome, cargo, banca))")
    .eq("id", topicoId)
    .single();
  if (!data) return null;
  const l = data as unknown as Linha;
  return {
    concurso: l.disciplinas.concursos.nome,
    cargo: l.disciplinas.concursos.cargo,
    banca: l.disciplinas.concursos.banca,
    disciplina: l.disciplinas.nome,
    topico: l.nome,
  };
}
