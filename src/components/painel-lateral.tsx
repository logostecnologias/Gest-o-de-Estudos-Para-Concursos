import Link from "next/link";
import { ChevronDown, LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { sair } from "@/app/actions/config";
import { diaLocal, diasEntre } from "@/lib/plano";
import type { Concurso, Disciplina } from "@/lib/tipos";

const NENHUM = ["00000000-0000-0000-0000-000000000000"];

/**
 * Parte de baixo do menu lateral (computador): revisões do dia, um cartão por
 * edital (empilhados, com as disciplinas recolhidas atrás de uma setinha) e a conta.
 */
export async function PainelLateral() {
  const { supabase } = await requireUser();
  const agora = new Date();

  const [{ data: claims }, { data: prefs }, { data: cs }, { count: vencidas }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("preferencias").select("timezone").maybeSingle(),
    supabase.from("concursos").select("*").order("ativo", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("cards").select("id", { count: "exact", head: true }).lte("due", agora.toISOString()).gt("state", 0),
  ]);
  const email = (claims?.claims?.email as string | undefined) ?? "";
  const hoje = diaLocal(agora, prefs?.timezone ?? "America/Fortaleza");
  const concursos = (cs ?? []) as Concurso[];

  const { data: ds } = await supabase
    .from("disciplinas")
    .select("*")
    .in("concurso_id", concursos.length ? concursos.map((c) => c.id) : NENHUM)
    .order("ordem");
  const todasDisciplinas = (ds ?? []) as Disciplina[];
  const { data: ts } = await supabase
    .from("topicos")
    .select("disciplina_id, status")
    .in("disciplina_id", todasDisciplinas.length ? todasDisciplinas.map((d) => d.id) : NENHUM);

  const cartoes = concursos.map((c) => {
    const disciplinas = todasDisciplinas
      .filter((d) => d.concurso_id === c.id)
      .map((d) => {
        const meus = (ts ?? []).filter((t) => t.disciplina_id === d.id);
        return { ...d, total: meus.length, feitos: meus.filter((t) => t.status === "estudado").length };
      });
    const total = disciplinas.reduce((s, d) => s + d.total, 0);
    const feitos = disciplinas.reduce((s, d) => s + d.feitos, 0);
    const faltam = c.data_prova ? diasEntre(hoje, c.data_prova) : null;
    return { concurso: c, disciplinas, pct: total ? feitos / total : 0, faltam };
  });

  return (
    <div className="mt-5 flex min-h-0 flex-1 flex-col gap-4">
      {!!vencidas && (
        <Link href="/revisar" className="cartao-lateral flex shrink-0 items-center justify-between gap-2 hover:bg-white">
          <span className="text-[13.5px] leading-snug">
            <span className="block font-semibold">{vencidas} {vencidas === 1 ? "card" : "cards"} para hoje</span>
            <span className="text-texto-2">Revisar agora</span>
          </span>
          <span className="grid h-7 min-w-7 place-items-center rounded-full bg-primaria px-2 text-[12.5px] font-semibold text-white tabular-nums">
            {vencidas}
          </span>
        </Link>
      )}

      {cartoes.length > 0 && (
        <div className="rolagem-fina -mr-1 flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
          {cartoes.map(({ concurso, disciplinas, pct, faltam }) => (
            <div key={concurso.id} className="cartao-lateral shrink-0 p-0!">
              <Link href={`/concursos/${concurso.id}`} className="block rounded-t-[16px] px-3.5 pt-3 pb-3 hover:bg-white/60">
                <span className="block text-[12px] text-texto-3">{concurso.ativo ? "Estudando para" : "Edital pausado"}</span>
                <span className="block truncate text-[14.5px] font-bold" title={concurso.cargo || concurso.nome}>
                  {concurso.cargo || concurso.nome}
                </span>
                <span className="block text-[13px] text-texto-2">
                  {faltam !== null && faltam >= 0 ? `Prova em ${faltam} ${faltam === 1 ? "dia" : "dias"}` : concurso.banca || "Seu concurso"}
                </span>
                <span className="mt-2 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-primaria/10">
                    <span className="block h-full rounded-full bg-primaria" style={{ width: `${pct * 100}%` }} />
                  </span>
                  <span className="text-[11.5px] text-texto-2 tabular-nums">{Math.round(pct * 100)}%</span>
                </span>
              </Link>
              {disciplinas.length > 0 && (
                <details className="group border-t border-black/5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-b-[16px] px-3.5 py-2 text-[12.5px] text-texto-2 select-none group-open:rounded-none hover:bg-white/60 hover:text-texto [&::-webkit-details-marker]:hidden">
                    {disciplinas.length} {disciplinas.length === 1 ? "disciplina" : "disciplinas"}
                    <ChevronDown size={16} className="shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden />
                  </summary>
                  <ul className="rolagem-fina max-h-[280px] overflow-y-auto border-t border-black/5 px-1.5 py-1.5">
                    {disciplinas.map((d) => (
                      <li key={d.id}>
                        <Link
                          href={`/concursos/${concurso.id}#d-${d.id}`}
                          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-texto-2 hover:bg-white/70 hover:text-texto"
                        >
                          <span className="min-w-0 flex-1 truncate" title={d.nome}>
                            {d.nome}
                          </span>
                          <span className="shrink-0 text-[11.5px] text-texto-3 tabular-nums">
                            {d.feitos}/{d.total}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </div>
      )}

      <form action={sair} className="mt-auto flex shrink-0 items-center gap-2.5 border-t border-black/5 px-2 pt-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primaria-suave text-[13px] font-semibold text-primaria uppercase">
          {email.slice(0, 1) || "?"}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] text-texto-2" title={email}>
          {email}
        </span>
        <button className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-texto-3 hover:bg-white/70 hover:text-vermelho" aria-label="Sair" title="Sair">
          <LogOut size={16} aria-hidden />
        </button>
      </form>
    </div>
  );
}
