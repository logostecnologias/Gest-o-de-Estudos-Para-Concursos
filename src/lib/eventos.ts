// Datas do edital: tipos, lembretes sugeridos e utilidades (servidor e navegador).
import { linksDoTexto } from "@/lib/links";

export const TIPOS_EVENTO = {
  inscricao_inicio: { rotulo: "Início das inscrições", lembrar: [0] },
  inscricao_fim: { rotulo: "Fim das inscrições", lembrar: [3, 1, 0] },
  isencao: { rotulo: "Pedido de isenção", lembrar: [2, 0] },
  pagamento: { rotulo: "Pagamento da taxa", lembrar: [2, 0] },
  prova: { rotulo: "Prova", lembrar: [30, 7, 1, 0] },
  resultado: { rotulo: "Resultado", lembrar: [0] },
  recurso: { rotulo: "Prazo de recurso", lembrar: [1, 0] },
  outro: { rotulo: "Outra data", lembrar: [1, 0] },
} as const;

export type TipoEvento = keyof typeof TIPOS_EVENTO;
export const TIPOS: TipoEvento[] = Object.keys(TIPOS_EVENTO) as TipoEvento[];

/** Opções de antecedência que o estudante pode marcar. */
export const ANTECEDENCIAS = [
  { dias: 30, rotulo: "30 dias antes" },
  { dias: 7, rotulo: "1 semana antes" },
  { dias: 3, rotulo: "3 dias antes" },
  { dias: 2, rotulo: "2 dias antes" },
  { dias: 1, rotulo: "1 dia antes" },
  { dias: 0, rotulo: "No dia" },
];

export function lembretesPadrao(tipo: TipoEvento): number[] {
  return [...TIPOS_EVENTO[tipo].lembrar];
}

export function rotuloAntecedencia(dias: number) {
  if (dias === 0) return "no dia";
  if (dias === 1) return "1 dia antes";
  if (dias === 7) return "1 semana antes";
  return `${dias} dias antes`;
}

export function textoAviso(titulo: string, faltam: number) {
  if (faltam === 0) return `Hoje: ${titulo}.`;
  if (faltam === 1) return `Amanhã: ${titulo}.`;
  return `Faltam ${faltam} dias: ${titulo}.`;
}

const MESES = "janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const RE_DATA = new RegExp(`\\b\\d{1,2}\\s*/\\s*\\d{1,2}(\\s*/\\s*\\d{2,4})?\\b|\\b\\d{1,2}º?\\s+de\\s+(${MESES})`, "i");

// Datas de normas ("Lei nº 9.503, de 23 de setembro de 1997") não são do calendário do concurso.
const RE_NORMA = /\b(lei|decreto|resolu[cç][aã]o|portaria|emenda|instru[cç][aã]o normativa|delibera[cç][aã]o|s[uú]mula)\b/i;

const RE_PROVA_ESCRITA = /provas? (objetivas?|escritas?|discursivas?|de conhecimentos?)|m[uú]ltipla escolha/i;
const RE_SELECAO = new RegExp(
  `${RE_PROVA_ESCRITA.source}|etapa [uú]nica|an[aá]lise (curricular|de t[ií]tulos|de experi[eê]ncia|de curr[ií]culo)|prova de t[ií]tulos|entrevista`,
  "i",
);

/**
 * Seleção sem prova escrita? Sinal determinístico, sem IA: o edital inteiro não fala em prova
 * objetiva/escrita/discursiva, mas fala em análise de títulos, currículo, experiência ou entrevista.
 */
export function semProvaEscrita(texto: string) {
  return !RE_PROVA_ESCRITA.test(texto) && /an[aá]lise (curricular|de t[ií]tulos|de experi[eê]ncia|de curr[ií]culo)|prova de t[ií]tulos|entrevista/i.test(texto);
}

/**
 * Editais escondem o cronograma em anexos no fim do PDF. Em vez de mandar o edital inteiro à IA,
 * manda o começo (órgão, banca, cargos) + os BLOCOS de linhas com datas, os mais densos primeiro:
 * a tabela do cronograma (dezenas de datas juntas) entra inteira antes das datas soltas do texto,
 * e blocos que só citam datas de leis ficam de fora.
 */
export function trechoParaInfo(texto: string, limite = 14_000) {
  // Sites citados no edital: a IA escolhe entre eles (e o servidor confere que o escolhido está aqui).
  const sites = linksDoTexto(texto)
    .slice(0, 12)
    .map((l) => `${l.link} (${l.vezes}x)`)
    .join("\n");
  // Quadro de vagas: é onde estão os cargos/funções, quase sempre num anexo longe do começo.
  const titulosQuadro = [...texto.matchAll(/QUADRO DE VAGAS|DISTRIBUI[ÇC][ÃA]O DAS VAGAS|QUADRO DE CARGOS/g)];
  const quadro = titulosQuadro.length ? texto.slice(titulosQuadro.at(-1)!.index!, titulosQuadro.at(-1)!.index! + 2_500) : "";
  // Frases que dizem como é a seleção (prova escrita, títulos, entrevista...).
  const selecao = [
    ...new Set(
      texto
        .split(/\r?\n|(?<=[.;])\s+/)
        .map((l, i, ls) => (RE_SELECAO.test(l) ? `${l} ${ls[i + 1] ?? ""}`.trim() : ""))
        .filter(Boolean),
    ),
  ]
    .join("\n")
    .slice(0, 1_200);
  const cabeca =
    texto.slice(0, 4_000) +
    (sites ? `\n\n[Sites citados no edital]\n${sites}` : "") +
    (selecao ? `\n\n[Como é a seleção]\n${selecao}` : "") +
    (quadro ? `\n\n[Quadro de vagas]\n${quadro}` : "");
  // PDFs às vezes chegam sem quebras de linha: quebra também em fim de frase.
  const linhas = texto.slice(4_000).split(/\r?\n|(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/);
  const comData = linhas.map((l) => RE_DATA.test(l));
  const deNorma = (i: number) => RE_NORMA.test(linhas[i]) || (i > 0 && RE_NORMA.test(linhas[i - 1]));

  // Blocos: linhas com data separadas por no máximo 3 linhas sem data. Pontos = datas que não são de normas.
  type Bloco = { ini: number; fim: number; pontos: number };
  const blocos: Bloco[] = [];
  linhas.forEach((_, i) => {
    if (!comData[i]) return;
    const ultimo = blocos.at(-1);
    if (ultimo && i - ultimo.fim <= 4) ultimo.fim = i;
    else blocos.push({ ini: i, fim: i, pontos: 0 });
    if (!deNorma(i)) blocos.at(-1)!.pontos++;
  });
  for (const b of blocos) {
    // Um título "Cronograma" logo antes (ou dentro) é sinal forte.
    const perto = linhas.slice(Math.max(0, b.ini - 3), b.fim + 1).join(" ");
    if (/cronograma|calend[aá]rio/i.test(perto)) b.pontos += 10;
  }

  // Escolhe os blocos por pontos (com 2 linhas de contexto antes), até o limite; depois volta à ordem do edital.
  const escolhidas = new Set<number>();
  let tamanho = cabeca.length + 60;
  for (const b of blocos.filter((b) => b.pontos > 0).sort((a, b) => b.pontos - a.pontos || a.ini - b.ini)) {
    const faixa: number[] = [];
    for (let i = Math.max(0, b.ini - 2); i <= b.fim; i++) if (!escolhidas.has(i)) faixa.push(i);
    const custo = faixa.reduce((s, i) => s + linhas[i].length + 1, 0);
    if (tamanho + custo > limite) {
      if (escolhidas.size) continue; // não cabe inteiro: tenta blocos menores
      // Bloco maior que o limite: entra o começo dele.
    }
    for (const i of faixa) {
      if (tamanho + linhas[i].length + 1 > limite) break;
      escolhidas.add(i);
      tamanho += linhas[i].length + 2;
    }
  }

  let datas = "";
  let anterior = -2;
  for (const i of [...escolhidas].sort((a, b) => a - b)) {
    const linha = linhas[i].trim();
    if (!linha) continue;
    datas += (i !== anterior + 1 ? "\n…\n" : "\n") + linha;
    anterior = i;
  }
  return `${cabeca}\n\n[Trechos do restante do edital que contêm datas]${datas}`.slice(0, limite);
}
