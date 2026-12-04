// Motor do "próximo passo": funções puras sobre os dados do estudante.
import type { Disciplina, Topico } from "@/lib/tipos";

/** Dia local "AAAA-MM-DD" no fuso do estudante. */
export function diaLocal(data: Date | string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(data));
}

export function horaLocal(data: Date, tz: string) {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(data),
  );
}

export function somarDias(dia: string, n: number) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diasEntre(de: string, ate: string) {
  return Math.round(
    (new Date(`${ate}T12:00:00Z`).getTime() - new Date(`${de}T12:00:00Z`).getTime()) / 86_400_000,
  );
}

/** Dias seguidos com atividade, terminando hoje (ou ontem, se hoje ainda não estudou). */
export function sequencia(diasComAtividade: Set<string>, hoje: string) {
  let dia = diasComAtividade.has(hoje) ? hoje : somarDias(hoje, -1);
  let n = 0;
  while (diasComAtividade.has(dia)) {
    n++;
    dia = somarDias(dia, -1);
  }
  return n;
}

/** Maior sequência de dias seguidos já feita. */
export function recorde(diasComAtividade: Set<string>) {
  const dias = [...diasComAtividade].sort();
  let melhor = 0;
  let atual = 0;
  let anterior: string | null = null;
  for (const d of dias) {
    atual = anterior && somarDias(anterior, 1) === d ? atual + 1 : 1;
    melhor = Math.max(melhor, atual);
    anterior = d;
  }
  return melhor;
}

/**
 * Próximo tópico a estudar, com INTERCALAÇÃO PROPORCIONAL AO PESO: cada disciplina recebe tópicos
 * novos na proporção do seu peso na prova (peso 2 entra o dobro de vezes que peso 1).
 * Escolhe a disciplina com pendências que está mais "atrasada" na sua cota: menor (tópicos estudados ÷ peso).
 * Empate: a que está há mais tempo sem estudo novo; depois, a de maior peso.
 * Peso 0 (fora da prova) só entra quando não sobra outra.
 * Dentro da disciplina, o primeiro tópico pendente na ordem do edital.
 */
export function proximoTopico(disciplinas: Disciplina[], topicos: Topico[]) {
  const porDisciplina = new Map<string, Topico[]>();
  for (const t of topicos) {
    const lista = porDisciplina.get(t.disciplina_id) ?? [];
    lista.push(t);
    porDisciplina.set(t.disciplina_id, lista);
  }

  const candidatas = disciplinas
    .map((d) => {
      const ts = (porDisciplina.get(d.id) ?? []).sort((a, b) => a.ordem - b.ordem);
      const pendente = ts.find((t) => t.status === "pendente");
      const ultimo = ts.reduce<number>(
        (max, t) => (t.estudado_em ? Math.max(max, new Date(t.estudado_em).getTime()) : max),
        0,
      );
      const estudados = ts.filter((t) => t.status !== "pendente").length;
      const peso = Number(d.peso);
      const cota = peso > 0 ? estudados / peso : Number.POSITIVE_INFINITY;
      return { disciplina: d, pendente, ultimo, cota, peso: peso > 0 ? peso : 0 };
    })
    .filter((c) => c.pendente);

  candidatas.sort(
    (a, b) =>
      (a.cota === b.cota ? 0 : a.cota < b.cota ? -1 : 1) || a.ultimo - b.ultimo || b.peso - a.peso,
  );
  const escolhida = candidatas[0];
  return escolhida ? { disciplina: escolhida.disciplina, topico: escolhida.pendente! } : null;
}

/**
 * Pontos fracos: tópicos com mais sinais de dificuldade recentes.
 * Erro em questão pesa 2; "Errei" numa revisão pesa 1; o total é dividido pela raiz do nº de revisões
 * para não punir quem simplesmente revisa muito.
 */
export function pontosFracos(
  erros: { topico_id: string }[],
  revisoes: { topico_id: string | null; rating: number }[],
  limite = 5,
) {
  const placar = new Map<string, { erros: number; esquecimentos: number; revisoes: number }>();
  const pegar = (id: string) => {
    let p = placar.get(id);
    if (!p) placar.set(id, (p = { erros: 0, esquecimentos: 0, revisoes: 0 }));
    return p;
  };
  for (const e of erros) pegar(e.topico_id).erros++;
  for (const r of revisoes) {
    if (!r.topico_id) continue;
    const p = pegar(r.topico_id);
    p.revisoes++;
    if (r.rating === 1) p.esquecimentos++;
  }
  return [...placar.entries()]
    .map(([topico_id, p]) => ({
      topico_id,
      ...p,
      score: (p.erros * 2 + p.esquecimentos) / Math.sqrt(Math.max(1, p.revisoes)),
    }))
    .filter((p) => p.erros + p.esquecimentos > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limite);
}

/** Projeção: no ritmo dos últimos 14 dias, quando o edital termina? */
export function projecao(params: {
  totalTopicos: number;
  estudados: number;
  estudadosUltimos14: number;
  hoje: string;
  dataProva: string | null;
}) {
  const { totalTopicos, estudados, estudadosUltimos14, hoje, dataProva } = params;
  const restantes = totalTopicos - estudados;
  const ritmo = estudadosUltimos14 / 14; // tópicos por dia
  const diasParaProva = dataProva ? diasEntre(hoje, dataProva) : null;
  const diasParaTerminar = restantes === 0 ? 0 : ritmo > 0 ? Math.ceil(restantes / ritmo) : null;
  // Reserva as últimas 2 semanas antes da prova só para revisão e simulados.
  const diasUteis = diasParaProva !== null ? Math.max(1, diasParaProva - 14) : null;
  const ritmoNecessario = diasUteis !== null && restantes > 0 ? restantes / diasUteis : null;
  return {
    restantes,
    ritmo,
    diasParaProva,
    diasParaTerminar,
    ritmoNecessario,
    noPrazo:
      diasParaTerminar !== null && diasUteis !== null ? diasParaTerminar <= diasUteis : null,
  };
}
