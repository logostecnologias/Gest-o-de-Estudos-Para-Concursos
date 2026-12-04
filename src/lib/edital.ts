// Utilidades do navegador para preparar o texto do edital antes de mandar à IA.

/** Lê o PDF no próprio navegador (não sobe o arquivo; editais passam fácil de 5 MB). */
/** Erro com mensagem pronta para mostrar ao aluno. */
export class ErroPDF extends Error {}

const MENSAGENS_PDF: Record<string, string> = {
  senha: "Esse PDF está protegido por senha. Baixe o edital de novo no site oficial ou cole o texto.",
  nao_pdf:
    "Esse arquivo não é um PDF de verdade (às vezes o site baixa uma página no lugar do edital). Baixe de novo pelo link oficial ou cole o texto.",
  grande: "Esse PDF é grande demais para abrir neste aparelho. Tente pelo computador ou cole o texto do edital.",
  invalido: "Esse PDF está corrompido ou incompleto. Baixe o edital de novo ou cole o texto.",
};

/**
 * Lê o texto do PDF. Primeiro no próprio navegador (rápido, o arquivo não sai do aparelho).
 * Se o navegador não der conta (Safari do iPhone, navegador antigo, pouca memória), manda para o servidor.
 */
export async function lerPDF(arquivo: File): Promise<string> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const inicio = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (!inicio.includes("%PDF")) throw new ErroPDF(MENSAGENS_PDF.nao_pdf);

  let texto: string;
  try {
    const ler = async () => {
      const { extractText, getDocumentProxy } = await import("unpdf");
      // Cópia: o leitor pode "transferir" o buffer, e o plano B ainda precisa dele.
      const pdf = await getDocumentProxy(bytes.slice());
      const { text } = await extractText(pdf, { mergePages: false });
      return (text as string[]).join("\n\n");
    };
    // Se travar sem dar erro, não deixa o aluno esperando: passa para o servidor.
    const limite = new Promise<never>((_, rejeitar) =>
      setTimeout(() => rejeitar(new Error("tempo esgotado no navegador")), 40_000),
    );
    texto = await Promise.race([ler(), limite]);
  } catch (e) {
    if ((e as { name?: string }).name === "PasswordException") throw new ErroPDF(MENSAGENS_PDF.senha);
    console.warn("Leitor de PDF do navegador falhou; tentando no servidor.", e);
    texto = await lerPDFNoServidor(bytes);
  }
  return texto.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
}

async function lerPDFNoServidor(bytes: Uint8Array): Promise<string> {
  let res: Response;
  try {
    res = await fetch("/api/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: bytes as BodyInit,
    });
  } catch {
    throw new ErroPDF("Sem conexão para abrir o PDF. Confira a internet e tente de novo.");
  }
  const corpo = (await res.json().catch(() => ({}))) as { texto?: string; erro?: string };
  if (res.ok && typeof corpo.texto === "string") return corpo.texto;
  if (res.status === 413) throw new ErroPDF(MENSAGENS_PDF.grande);
  if (res.status === 401) throw new ErroPDF("Sua sessão expirou. Entre de novo e tente outra vez.");
  throw new ErroPDF(MENSAGENS_PDF[corpo.erro ?? ""] ?? MENSAGENS_PDF.invalido);
}

/**
 * Tenta achar o conteúdo programático: a última ocorrência do título em maiúsculas
 * (a primeira costuma ser só uma menção no corpo do edital), até o próximo anexo.
 */
export function acharConteudoProgramatico(texto: string): string {
  const titulos = [...texto.matchAll(/CONTE[ÚU]DOS? PROGRAM[ÁA]TICOS?/g)];
  let inicio = titulos.length ? titulos[titulos.length - 1].index! : -1;
  if (inicio < 0) {
    const m = texto.search(/conte[úu]dos? program[áa]ticos?/i);
    inicio = m;
  }
  if (inicio < 0) return texto;
  const depois = texto.slice(inicio + 30);
  const proximoAnexo = depois.search(/\n\s*ANEXO\s+[IVXL]+\b/);
  const trecho = proximoAnexo > 0 ? texto.slice(inicio, inicio + 30 + proximoAnexo) : texto.slice(inicio);
  // Se o trecho ficou curto demais, provavelmente foi uma menção; devolve tudo para o estudante recortar.
  return trecho.length < 800 ? texto : trecho.trim();
}

// ---------- Recorte por cargo ----------
// Editais conjuntos (vários órgãos/cargos) trazem o conteúdo de todos no mesmo anexo.
// Mandar tudo em pedaços faz a IA perder de vista a quem cada pedaço pertence.
// Então: achamos os títulos (linhas em maiúsculas), a IA classifica só os títulos,
// e o recorte do texto é feito aqui, de forma determinística.

export type Titulo = { linha: number; texto: string };
export type MarcasSecoes = { comum: number[]; meu_cargo: number[]; outro_cargo: number[] };

/** Linha curta quase toda em maiúsculas: candidata a título de seção. */
function ehTitulo(t: string) {
  if (t.length < 4 || t.length > 140) return false;
  const letras = t.replace(/[^\p{L}]/gu, "");
  if (letras.length < 4) return false;
  return letras.replace(/[^\p{Lu}]/gu, "").length / letras.length >= 0.8;
}

export function acharTitulos(texto: string, limite = 400): Titulo[] {
  const titulos: Titulo[] = [];
  texto.split("\n").forEach((bruta, linha) => {
    const t = bruta.trim();
    if (ehTitulo(t)) titulos.push({ linha, texto: t });
  });
  return titulos.slice(0, limite);
}

// Início de item de lista: "1.", "1.2", "a)", "•", "-", "ANEXO".
const INICIO_ITEM = /^(\d+(\.\d+)*[.)\-–]?\s|[a-z]\)\s|[•●▪◦\-–—]\s|ANEXO\b)/;

/**
 * O PDF quebra a linha no fim de cada linha da página, no meio da frase.
 * Junta essas linhas para o texto ler como parágrafo, mas mantém os títulos
 * (que o recorte por cargo usa) e os itens numerados em linhas próprias.
 */
export function juntarLinhas(texto: string): string {
  const saida: string[] = [];
  for (const bruta of texto.split("\n")) {
    const l = bruta.trim();
    const ant = saida.length ? saida[saida.length - 1] : "";
    if (l && ant && !/[.;:!?]$/.test(ant) && !ehTitulo(ant) && !ehTitulo(l) && !INICIO_ITEM.test(l)) {
      saida[saida.length - 1] = `${ant} ${l}`;
    } else {
      saida.push(l);
    }
  }
  return saida.join("\n").replace(/\n{3,}/g, "\n\n");
}

/**
 * Mantém só o que vem depois de títulos "comum" ou "meu_cargo", até o próximo título
 * "outro_cargo". Títulos neutros (não listados) não mudam o estado.
 * Devolve null se a IA não achou o cargo: aí o estudante recorta à mão.
 */
export function recortarPorCargo(texto: string, marcas: MarcasSecoes): string | null {
  if (!marcas.meu_cargo.length) return null;
  const estado = new Map<number, boolean>();
  for (const l of marcas.outro_cargo) estado.set(l, false);
  for (const l of marcas.comum) estado.set(l, true);
  for (const l of marcas.meu_cargo) estado.set(l, true);

  let manter = true; // texto antes do primeiro título (observações gerais)
  const saida: string[] = [];
  texto.split("\n").forEach((linha, i) => {
    if (estado.has(i)) manter = estado.get(i)!;
    if (manter) saida.push(linha);
  });
  const r = saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return r.length >= 200 ? r : null;
}

// ---------- Tabela de provas (questões e pesos) ----------

/** Minúsculas, sem acento, espaços normalizados — mantendo o mesmo comprimento do texto original. */
function dobrar(s: string) {
  return [...s].map((c) => (/\s/.test(c) ? " " : (c.normalize("NFD")[0] ?? c).toLowerCase())).join("");
}

function acharCargo(textoDobrado: string, cargo: string, de: number, ate: number): number {
  const tentativas = [cargo, cargo.split(/\s[–—-]\s|\s\(/)[0]];
  for (const t of tentativas) {
    const palavras = dobrar(t).split(" ").filter(Boolean).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!palavras.length) continue;
    const re = new RegExp(palavras.join("\\s+"), "g");
    re.lastIndex = de;
    const m = re.exec(textoDobrado);
    if (m && m.index < ate) return m.index;
  }
  return -1;
}

/**
 * Acha a tabela que diz quantas questões e qual o peso de cada prova/bloco
 * (procura "peso" perto de "questões") e recorta em volta do cargo escolhido.
 * Os índices do texto dobrado batem com os do original, então o recorte sai do original.
 */
export function acharTabelaDeProvas(texto: string, cargo: string): string | null {
  const d = dobrar(texto);
  const re = /\bpesos?\b/g;
  let m: RegExpExecArray | null;
  let ini = -1;
  while ((m = re.exec(d))) {
    const janela = d.slice(Math.max(0, m.index - 1500), m.index + 1500);
    if (/quest(o|a)es/.test(janela)) {
      ini = Math.max(0, m.index - 1500);
      break;
    }
  }
  if (ini < 0) return null;
  const pos = cargo.trim() ? acharCargo(d, cargo, ini, ini + 60_000) : -1;
  let tabela: string;
  let fimTabela: number;
  if (pos < 0) {
    tabela = texto.slice(ini, ini + 8_000);
    fimTabela = ini + 8_000;
  } else {
    const cabecalho = texto.slice(ini, Math.min(ini + 1_500, pos));
    const inicioCargo = Math.max(ini + cabecalho.length, pos - 1_200);
    tabela = `${cabecalho}\n[...]\n${texto.slice(inicioCargo, pos + 2_500)}`;
    fimTabela = pos + 2_500;
  }
  const citacoes = trechosQueCitamPeso(texto, ini, fimTabela);
  return citacoes ? `${tabela}\n\n[Outros trechos do edital que falam de peso]\n${citacoes}` : tabela;
}

/**
 * Em PDF a tabela de provas costuma vir desalinhada; muitos editais repetem o peso por extenso
 * no capítulo de julgamento ("peso 2 à nota da Prova de Conhecimentos Específicos").
 * Junta essas passagens (fora da tabela), só as que falam de nota/prova/questão.
 */
function trechosQueCitamPeso(texto: string, iniTabela: number, fimTabela: number, max = 3_000) {
  const linhas = texto.split("\n");
  const linhasD = linhas.map(dobrar);
  const usadas = new Set<number>();
  const partes: string[] = [];
  let total = 0;
  let pos = 0;
  for (let i = 0; i < linhasD.length && total < max; i++) {
    const inicio = pos;
    pos += linhasD[i].length + 1;
    if (inicio >= iniTabela && inicio < fimTabela) continue;
    if (!/\bpesos?\b/.test(linhasD[i])) continue;
    const de = Math.max(0, i - 4);
    const ate = Math.min(linhas.length, i + 3);
    const janela = linhasD.slice(de, ate).join(" ");
    if (!/\b(nota|notas|prova|provas|questao|questoes)\b/.test(janela)) continue;
    const novas = [];
    for (let j = de; j < ate; j++) {
      if (usadas.has(j)) continue;
      usadas.add(j);
      novas.push(linhas[j]);
    }
    if (!novas.length) continue;
    const parte = novas.join("\n");
    partes.push(parte);
    total += parte.length;
  }
  return partes.join("\n[...]\n").slice(0, max);
}

/** Divide em pedaços de ~tamanho caracteres, respeitando quebras de linha. */
export function dividirEmTrechos(texto: string, tamanho = 9_000): string[] {
  const trechos: string[] = [];
  let atual = "";
  for (const linha of texto.split(/\n/)) {
    if (atual.length + linha.length + 1 > tamanho && atual) {
      trechos.push(atual);
      atual = "";
    }
    // linha gigante (PDF sem quebras): corta em fim de frase
    if (linha.length > tamanho) {
      let resto = linha;
      while (resto.length > tamanho) {
        const janela = resto.slice(0, tamanho);
        const corte = Math.max(janela.lastIndexOf(". "), janela.lastIndexOf("; "));
        const fim = corte > tamanho / 2 ? corte + 1 : tamanho;
        trechos.push(resto.slice(0, fim));
        resto = resto.slice(fim).trimStart();
      }
      atual = resto;
      continue;
    }
    atual += (atual ? "\n" : "") + linha;
  }
  if (atual.trim()) trechos.push(atual);
  return trechos;
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type DisciplinaRascunho = { chave: string; nome: string; peso: number; topicos: string[]; bloco?: string };
export type BlocoProva = { nome: string; questoes?: number | null; peso?: number | null; objetiva?: boolean };

/** Junta as disciplinas devolvidas por trecho (a mesma disciplina pode aparecer em dois pedaços). */
export function juntarArvores(
  lista: { nome: string; topicos: string[]; bloco?: string | null }[][],
  blocos: BlocoProva[] = [],
): DisciplinaRascunho[] {
  const mapa = new Map<string, DisciplinaRascunho>();
  for (const arvore of lista) {
    for (const d of arvore) {
      const k = normalizar(d.nome);
      if (!k) continue;
      let atual = mapa.get(k);
      if (!atual) mapa.set(k, (atual = { chave: k, nome: d.nome.trim(), peso: 1, topicos: [] }));
      if (!atual.bloco) {
        const b = acharBloco(blocos, d.bloco, d.nome);
        if (b) {
          atual.bloco = b.nome;
          atual.peso = b.peso ?? 1;
        }
      }
      const vistos = new Set(atual.topicos.map(normalizar));
      for (const t of d.topicos) {
        const nt = normalizar(t);
        if (nt && !vistos.has(nt)) {
          atual.topicos.push(t.trim());
          vistos.add(nt);
        }
      }
    }
  }
  return [...mapa.values()].filter((d) => d.topicos.length);
}

/** Liga a disciplina ao bloco da tabela de provas: pelo bloco que a IA indicou ou, se não houver, pelo nome. */
function acharBloco(blocos: BlocoProva[], indicado: string | null | undefined, disciplina: string) {
  const objetivos = blocos.filter((b) => b.objetiva !== false);
  if (!objetivos.length) return null;
  for (const alvo of [indicado, disciplina]) {
    const n = alvo ? normalizar(alvo) : "";
    if (!n) continue;
    const exato = objetivos.find((b) => normalizar(b.nome) === n);
    if (exato) return exato;
    const parcial = objetivos.find((b) => {
      const nb = normalizar(b.nome);
      return nb.includes(n) || n.includes(nb);
    });
    if (parcial) return parcial;
  }
  return null;
}
