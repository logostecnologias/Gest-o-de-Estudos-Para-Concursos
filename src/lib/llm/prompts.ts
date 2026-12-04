import "server-only";
import { z } from "zod";

// ---------- Edital ----------

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const EventoSchema = z.object({
  titulo: z.string().trim().min(1),
  tipo: z
    .enum(["inscricao_inicio", "inscricao_fim", "isencao", "pagamento", "prova", "resultado", "recurso", "outro"])
    .catch("outro"),
  data: z.string().regex(DATA_ISO),
  link: z.string().nullish().catch(null),
});

export const InfoEditalSchema = z.object({
  orgao: z.string().nullish(),
  banca: z.string().nullish(),
  site: z.string().nullish().catch(null),
  // Seleção sem prova escrita (só títulos, currículo, experiência, entrevista): não há matérias.
  sem_prova: z.boolean().catch(false),
  cargos: z.array(z.string()).catch([]),
  data_prova: z.string().regex(DATA_ISO).nullish().catch(null),
  // Um item malformado é descartado sozinho, sem derrubar o cronograma inteiro.
  eventos: z
    .array(z.unknown())
    .catch([])
    .transform((lista) =>
      lista.flatMap((e) => {
        const r = EventoSchema.safeParse(e);
        return r.success ? [r.data] : [];
      }),
    ),
});
export type InfoEdital = z.infer<typeof InfoEditalSchema>;

export const PROMPT_INFO_EDITAL = `Você lê editais de concursos públicos brasileiros.
Extraia do texto: órgão, banca organizadora, lista de cargos (ou funções/especialidades; procure no "[Quadro de vagas]"), data da prova objetiva e o CRONOGRAMA (todas as datas importantes para o candidato).

"sem_prova": true SOMENTE se a seleção NÃO tiver nenhuma prova escrita (objetiva ou discursiva) para nenhum cargo, ou seja, for só análise de títulos, currículo, experiência profissional e/ou entrevista. Se houver prova escrita, false.

Para o cronograma, cada item tem:
- "titulo": descrição curta e clara (ex.: "Fim das inscrições", "Prova objetiva", "Pagamento da taxa de inscrição", "Resultado preliminar", "Recurso contra o gabarito").
- "tipo": um de inscricao_inicio, inscricao_fim, isencao, pagamento, prova, resultado, recurso, outro.
- "data": AAAA-MM-DD.

Períodos (ex.: "26/01 a 27/01/2027", "de 10 a 20 de janeiro"): crie DOIS itens, um com a primeira data e "(início)" no título, outro com a última data e "(último dia)" no título. Ex.: "Recurso contra o resultado da isenção (início)" em 26/01 e "Recurso contra o resultado da isenção (último dia)" em 27/01. Para inscrições use os tipos inscricao_inicio e inscricao_fim.

Regras:
- Se houver uma tabela de cronograma, traga TODAS as linhas dela, uma por atividade (ou duas, se for período). Não resuma, não agrupe e não pule nenhuma, inclusive resultados, divulgações, recursos, títulos, heteroidentificação e resultado final.
- Se a linha tiver horário (ex.: "a partir das 17h"), coloque-o no título.
- Use somente datas escritas no texto. Não invente nem calcule datas.
- Se o ano não estiver na data, deduza pelo ano do edital.
- Ignore datas de leis e decretos (ex.: "Lei nº 9.503, de 23 de setembro de 1997").
- Se não encontrar algo, use null ou lista vazia.

Links:
- "site": o endereço onde o candidato acompanha ESTE concurso (normalmente o site da banca), copiado exatamente da lista "[Sites citados no edital]" (normalmente o mais citado). Não use sites de leis, do Diário Oficial ou do governo em geral se houver o da banca.
- "link" de um item do cronograma: só se o texto indicar um endereço ESPECÍFICO para aquela etapa, diferente do "site". Senão, null.
- NUNCA invente, complete ou adivinhe endereços. Se não estiver escrito no texto, use null.

Formato: {"orgao": string|null, "banca": string|null, "site": string|null, "sem_prova": boolean, "cargos": string[], "data_prova": string|null, "eventos": [{"titulo": string, "tipo": string, "data": "AAAA-MM-DD", "link": string|null}]}`;

const Linhas = z.array(z.coerce.number().int().nonnegative()).catch([]);
export const SecoesSchema = z.object({ comum: Linhas, meu_cargo: Linhas, outro_cargo: Linhas });

export function promptSecoes(cargo: string) {
  return `Você recebe os TÍTULOS do conteúdo programático de um edital de concurso, um por linha, no formato "número: título".
Muitos editais trazem vários órgãos e cargos no mesmo anexo. O estudante concorre ao cargo "${cargo}".

Classifique os títulos que indicam A QUEM o conteúdo seguinte se destina:
- "comum": conteúdo que vale para o cargo do estudante junto com outros (ex.: "CONHECIMENTOS GERAIS PARA TODOS OS CARGOS", "CONHECIMENTOS BÁSICOS - NÍVEL SUPERIOR" quando o cargo é de nível superior).
- "meu_cargo": o título do cargo "${cargo}" (e do órgão dele, se o título for só do órgão desse cargo).
- "outro_cargo": títulos de OUTROS cargos, especialidades ou órgãos, e de conhecimentos gerais de outro nível de escolaridade.

Não liste títulos neutros, que não dizem a quem o conteúdo se destina: nomes de disciplinas, "CONHECIMENTOS ESPECÍFICOS" sozinho, "CONTEÚDO PROGRAMÁTICO", anexos, observações.
Se o cargo tiver especialidade e o título trouxer outra especialidade do mesmo cargo, é "outro_cargo".
Títulos só de órgão e/ou nível (ex.: "DETRAN – ENSINO MÉDIO"): se o nível for diferente do nível do cargo do estudante (veja nos títulos vizinhos), é "outro_cargo", mesmo que o órgão seja o dele.

Formato: {"comum": [números], "meu_cargo": [números], "outro_cargo": [números]}`;
}

// ---------- Pesos ----------

const numeroOuNulo = z.coerce.number().positive().max(1000).nullish().catch(null);
export const PesosSchema = z.object({
  blocos: z
    .array(z.unknown())
    .catch([])
    .transform((lista) =>
      lista.flatMap((b) => {
        const r = z
          .object({
            nome: z.string().trim().min(1),
            questoes: numeroOuNulo,
            peso: numeroOuNulo,
            objetiva: z.boolean().catch(true),
          })
          .safeParse(b);
        return r.success ? [r.data] : [];
      }),
    ),
});
export type Bloco = z.infer<typeof PesosSchema>["blocos"][number];

export function promptPesos(cargo: string) {
  return `Você lê a tabela de provas de um edital de concurso público brasileiro (texto extraído de PDF; a tabela pode vir desalinhada, com os números em linhas separadas depois dos nomes).
O estudante concorre ao cargo "${cargo}". Extraia SÓ as provas/blocos desse cargo, ignorando os outros cargos.

Para cada bloco ou disciplina da tabela desse cargo (ex.: "Conhecimentos Gerais", "Conhecimentos Específicos", "Língua Portuguesa", "Redação"):
- "nome": como está na tabela.
- "questoes": número de questões (null se não houver).
- "peso": peso de cada questão/bloco (null se a tabela não trouxer peso).
- "objetiva": true para prova objetiva; false para discursiva, redação, títulos, prática, TAF.

Regras:
- Use só números escritos no trecho. Não invente. Se a tabela não tiver o cargo, devolva {"blocos": []}.
- Em tabelas desalinhadas, as colunas costumam vir em ordem (todas as questões, depois todos os pesos). Confira pela soma/coerência com o cabeçalho.
- Se houver "Outros trechos do edital que falam de peso" dizendo o peso por extenso (ex.: "peso 2 (dois) à nota da Prova de Conhecimentos Específicos"), ISSO PREVALECE sobre a leitura da tabela, desde que valha para este cargo.

Formato: {"blocos": [{"nome": string, "questoes": number|null, "peso": number|null, "objetiva": boolean}]}`;
}

const DisciplinaSchema = z.object({
  nome: z.string().trim().min(1),
  topicos: z.array(z.string()).catch([]).transform((ts) => ts.map((t) => t.trim()).filter(Boolean)),
  bloco: z.string().nullish().catch(null),
});
export const ArvoreSchema = z.object({
  // Uma disciplina malformada é descartada sozinha, sem derrubar o trecho inteiro.
  disciplinas: z
    .array(z.unknown())
    .catch([])
    .transform((lista) =>
      lista.flatMap((d) => {
        const r = DisciplinaSchema.safeParse(d);
        return r.success ? [r.data] : [];
      }),
    ),
});
export type Arvore = z.infer<typeof ArvoreSchema>;

export function promptArvore(cargo: string, blocos: string[] = [], continuaDe?: string) {
  return `Você organiza o CONTEÚDO PROGRAMÁTICO de editais de concursos públicos brasileiros.
Recebe um trecho do edital e devolve as disciplinas e seus tópicos.

Regras:
- Copie os tópicos do edital; não invente, não resuma a ponto de perder conteúdo, não acrescente nada que não esteja no texto.
- Quebre listas longas separadas por ponto, ponto e vírgula ou numeração (1., 1.1, 2.) em tópicos individuais e estudáveis.
- Mantenha referências legais exatas (ex.: "Lei nº 9.503/1997 (CTB): arts. 1º a 20").
- ${cargo ? `O estudante concorre ao cargo "${cargo}". Se o trecho trouxer conteúdos de vários cargos, extraia APENAS os de conhecimentos gerais/básicos comuns e os deste cargo.` : "Extraia todas as disciplinas do trecho."}
- Ignore texto que não seja conteúdo programático (inscrição, taxas, recursos etc.). Se o trecho não tiver conteúdo programático, devolva {"disciplinas": []}.
- Se o trecho começar ou terminar no meio de uma disciplina, inclua mesmo assim com o nome que conseguir identificar.
${
  continuaDe
    ? `- O trecho anterior terminou na disciplina "${continuaDe}". Se este trecho começar sem um novo nome de disciplina, esse começo é a continuação dela: use exatamente o nome "${continuaDe}".`
    : ""
}
${
  blocos.length
    ? `- A prova deste cargo é dividida nestes blocos: ${blocos.map((b) => `"${b}"`).join(", ")}. Em "bloco", diga a qual deles cada disciplina pertence (use o título do edital sob o qual ela aparece, ex.: "CONHECIMENTOS GERAIS"/"CONHECIMENTOS ESPECÍFICOS"; se um bloco tiver o mesmo nome da disciplina, é ele). Copie o nome do bloco exatamente. Se não der para saber, use null.`
    : `- Use "bloco": null.`
}

Formato: {"disciplinas": [{"nome": "Língua Portuguesa", "topicos": ["Compreensão e interpretação de textos", "..."], "bloco": "Conhecimentos Gerais"}]}`;
}

// ---------- Cards ----------

export const CardsSchema = z.object({
  cards: z
    .array(
      z.object({
        tipo: z.enum(["flashcard", "pergunta"]).catch("flashcard"),
        frente: z.string().min(1),
        verso: z.string().min(1),
      }),
    )
    .min(1),
});
export type CardsGerados = z.infer<typeof CardsSchema>;

type Contexto = {
  concurso: string;
  cargo?: string | null;
  banca?: string | null;
  disciplina: string;
  topico: string;
};

function cabecalho(c: Contexto) {
  return [
    `Concurso: ${c.concurso}${c.cargo ? ` — cargo ${c.cargo}` : ""}`,
    c.banca ? `Banca: ${c.banca}` : null,
    `Disciplina: ${c.disciplina}`,
    `Tópico do edital: ${c.topico}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export const PROMPT_CARDS = `Você cria material de revisão para concursos públicos brasileiros, usando repetição espaçada e recuperação ativa.

Tipos:
- "flashcard": frente curta com UMA ideia (conceito, prazo, número, competência, exceção); verso direto, com o fundamento (ex.: artigo de lei) quando houver.
- "pergunta": pergunta aberta que obrigue o estudante a explicar ou aplicar com as próprias palavras (por que, compare, o que acontece se); verso com a resposta esperada em 2 a 5 linhas.

Regras:
- Foque no que costuma cair em prova da banca informada: literalidade de lei, exceções, prazos, competências, pegadinhas clássicas.
- Um fato por card. Nada de card com lista enorme.
- Se o estudante enviou material de apoio, baseie-se nele e não o contradiga.
- Não invente número de artigo, prazo ou valor de que você não tem certeza. Na dúvida, formule sem o número.
- Português do Brasil.

Formato: {"cards": [{"tipo": "flashcard" | "pergunta", "frente": "...", "verso": "..."}]}`;

export function promptCardsTopico(c: Contexto, quantidade: number, material?: string) {
  return `${cabecalho(c)}

Crie ${quantidade} cards sobre este tópico (cerca de 70% flashcards e 30% perguntas).
${material ? `\nMaterial de apoio enviado pelo estudante:\n"""\n${material.slice(0, 20_000)}\n"""` : ""}`;
}

const MOTIVOS: Record<string, string> = {
  nao_sabia: "não sabia o conteúdo",
  confundi: "confundiu com outro conceito",
  desatencao: "errou por desatenção",
  interpretacao: "errou na interpretação do enunciado",
  outro: "outro motivo",
};

export function promptCardsErro(
  c: Contexto,
  erro: {
    enunciado?: string | null;
    minha_resposta?: string | null;
    resposta_correta?: string | null;
    motivo?: string | null;
    observacao?: string | null;
  },
) {
  return `${cabecalho(c)}

O estudante ERROU uma questão. Crie de 2 a 4 cards que ataquem exatamente a lacuna que causou o erro
(não a questão inteira): o conceito que faltou, a distinção que ele confundiu ou a pegadinha que o pegou.
Inclua pelo menos 1 card do tipo "pergunta".

Questão: ${erro.enunciado || "(não informada)"}
Resposta do estudante: ${erro.minha_resposta || "(não informada)"}
Resposta correta: ${erro.resposta_correta || "(não informada)"}
Motivo do erro: ${erro.motivo ? MOTIVOS[erro.motivo] ?? erro.motivo : "(não informado)"}
${erro.observacao ? `Observação do estudante: ${erro.observacao}` : ""}`;
}
