import "server-only";
import type { z } from "zod";

/**
 * Adaptador de IA plugável.
 *
 * LLM_PROVIDER: groq | openai | openrouter | gemini | deepseek | ollama | anthropic | custom
 * LLM_API_KEY:  chave do provedor (ollama não precisa)
 * LLM_MODEL:    modelo (obrigatório, exceto anthropic)
 * LLM_BASE_URL: só para "custom" (qualquer API compatível com OpenAI) ou para sobrescrever a padrão
 * LLM_REASONING_EFFORT: opcional (low | medium | high) para modelos que "pensam" antes de responder.
 *   Padrão "low" nos gpt-oss: o raciocínio gasta o limite de saída e a resposta vinha cortada.
 * LLM_MAX_TOKENS: opcional, teto da resposta (padrão 4096).
 * LLM_MODEL_RESERVA: opcional, modelo usado quando o principal bate no limite de uso
 *   (ex.: no Groq grátis cada modelo tem sua cota diária; openai/gpt-oss-20b serve de reserva do 120b).
 */

const BASE_URLS: Record<string, string> = {
  groq: "https://api.groq.com/openai/v1",
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  deepseek: "https://api.deepseek.com/v1",
  ollama: "http://localhost:11434/v1",
};

const ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-5-5";

export class LLMError extends Error {}
/** A resposta bateu no teto de tokens: veio incompleta (ex.: árvore do edital pela metade). */
export class RespostaCortada extends LLMError {}
/**
 * Limite de uso do provedor. `esperarSegundos`: limite curto (por minuto), em que vale o APARELHO
 * esperar e tentar de novo. null: limite longo (por dia) ou sem previsão, em que não adianta esperar.
 */
export class LimiteIA extends LLMError {
  constructor(
    mensagem: string,
    readonly esperarSegundos: number | null,
  ) {
    super(mensagem);
  }
}

const MAX_TOKENS = Number(process.env.LLM_MAX_TOKENS) || 4096;
// Provedores que aceitam max_completion_tokens; os demais recebem max_tokens.
const USA_MAX_COMPLETION = new Set(["groq", "openai", "openrouter"]);

function esforcoDeRaciocinio(model: string) {
  const env = process.env.LLM_REASONING_EFFORT?.trim().toLowerCase();
  if (env) return env === "none" ? "" : env;
  return /gpt-oss/i.test(model) ? "low" : "";
}

type Config = { provider: string; apiKey: string; model: string; baseUrl: string };

function config(): Config {
  const provider = (process.env.LLM_PROVIDER || "groq").toLowerCase();
  const apiKey = process.env.LLM_API_KEY || "";
  const model =
    process.env.LLM_MODEL || (provider === "anthropic" ? ANTHROPIC_DEFAULT_MODEL : "");
  const baseUrl =
    process.env.LLM_BASE_URL ||
    (provider === "anthropic" ? "https://api.anthropic.com/v1" : BASE_URLS[provider] || "");

  if (!model) throw new LLMError("Defina LLM_MODEL no .env (ex.: o modelo do Groq que você usa).");
  if (!baseUrl) throw new LLMError(`Provedor "${provider}" desconhecido. Use LLM_PROVIDER=custom e LLM_BASE_URL.`);
  if (!apiKey && provider !== "ollama") throw new LLMError("Defina LLM_API_KEY no .env.");
  return { provider, apiKey, model, baseUrl };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch com nova tentativa em 429/5xx, respeitando retry-after (limites do plano grátis do Groq).
 * Aqui no servidor só espera esperas MUITO curtas: a hospedagem corta a requisição em ~60s.
 * Espera maior volta para o aparelho do aluno, que mostra a contagem e tenta de novo (ver LimiteIA).
 */
async function fetchComRetry(url: string, init: RequestInit, tentativas = 3): Promise<Response> {
  const inicio = Date.now();
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    if (res.ok || i >= tentativas - 1 || (res.status !== 429 && res.status < 500)) return res;
    if (res.headers.get("x-should-retry") === "false") return res;
    const ra = Number(res.headers.get("retry-after"));
    const espera = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000 * 2 ** i;
    if (espera > 8_000 || Date.now() - inicio + espera > 15_000) return res;
    await sleep(espera);
  }
}

/** "Tente de novo em X min", a partir do retry-after (segundos) do provedor. */
function emQuanto(segundos: number | null) {
  if (!segundos) return "alguns minutos";
  const min = Math.ceil(segundos / 60);
  return min <= 1 ? "1 minuto" : min < 60 ? `${min} minutos` : `${Math.ceil(min / 60)} hora(s)`;
}

/** Até quanto vale o aparelho esperar a vez (limite por minuto). Mais que isso, é erro com prazo. */
const ESPERA_NO_APARELHO_MAX = 90;

/** Transforma a resposta 429 (ou 413 de cota) em LimiteIA, com o prazo certo. */
async function limiteDa(res: Response, cfg: Config) {
  const corpo = await res.text();
  const porDia = /per day|\(TPD\)|\(RPD\)/i.test(corpo);
  // "Request too large" (pedido maior que a cota do minuto inteira): esperar não resolve.
  const grandeDemais = res.status === 413 || /request too large/i.test(corpo);
  const ra = Number(res.headers.get("retry-after"));
  const segundos = Number.isFinite(ra) && ra > 0 ? Math.ceil(ra) : null;
  console.error(`IA (${cfg.provider}/${cfg.model}) no limite:`, corpo.slice(0, 300));
  if (porDia) return new LimiteIA(`A IA atingiu o limite de uso de hoje. Tente de novo em ${emQuanto(segundos)}.`, null);
  if (grandeDemais) return new LimiteIA("O pedido ficou grande demais para a IA agora. Tente de novo em 1 minuto.", null);
  const curto = segundos !== null && segundos <= ESPERA_NO_APARELHO_MAX;
  return new LimiteIA(`A IA está ocupada no momento. Tente de novo em ${emQuanto(segundos)}.`, curto ? segundos : null);
}

async function chatOpenAICompat(cfg: Config, system: string, user: string, json: boolean): Promise<string> {
  try {
    return await chatOpenAICompatModelo(cfg, system, user, json);
  } catch (e) {
    // Limite do modelo principal: tenta o modelo reserva (no Groq a cota é por modelo), se houver.
    const reserva = process.env.LLM_MODEL_RESERVA?.trim();
    if (!(e instanceof LimiteIA) || !reserva || reserva === cfg.model) throw e;
    console.warn(`IA: ${cfg.model} no limite; tentando o modelo reserva ${reserva}.`);
    try {
      return await chatOpenAICompatModelo({ ...cfg, model: reserva }, system, user, json);
    } catch (e2) {
      if (!(e2 instanceof LimiteIA)) throw e2;
      // Os dois no limite: vale a menor espera curta que houver (o aparelho espera e tenta de novo).
      const esperas = [e.esperarSegundos, e2.esperarSegundos].filter((x): x is number => x !== null);
      return Promise.reject(esperas.length ? (e.esperarSegundos === Math.min(...esperas) ? e : e2) : e);
    }
  }
}

async function chatOpenAICompatModelo(cfg: Config, system: string, user: string, json: boolean) {
  const body: Record<string, unknown> = {
    model: cfg.model,
    temperature: 0.3,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
  if (json) body.response_format = { type: "json_object" };
  body[USA_MAX_COMPLETION.has(cfg.provider) ? "max_completion_tokens" : "max_tokens"] = MAX_TOKENS;
  const esforco = esforcoDeRaciocinio(cfg.model);
  if (esforco) body.reasoning_effort = esforco;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

  let res = await fetchComRetry(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  // Alguns provedores/modelos não aceitam response_format/reasoning_effort, ou falham ao validar o JSON: tenta sem.
  if (res.status === 400) {
    delete body.response_format;
    delete body.reasoning_effort;
    res = await fetchComRetry(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }
  if (res.status === 429 || res.status === 413) throw await limiteDa(res, cfg);
  if (!res.ok) throw new LLMError(`IA (${cfg.provider}) respondeu ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
  const escolha = data.choices?.[0];
  if (escolha?.finish_reason === "length") throw new RespostaCortada("A resposta da IA veio cortada (longa demais).");
  return escolha?.message?.content ?? "";
}

async function chatAnthropic(cfg: Config, system: string, user: string) {
  const res = await fetchComRetry(`${cfg.baseUrl}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: Math.max(MAX_TOKENS, 8000),
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (res.status === 429) throw await limiteDa(res, cfg);
  if (!res.ok) throw new LLMError(`IA (anthropic) respondeu ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string };
  if (data.stop_reason === "max_tokens") throw new RespostaCortada("A resposta da IA veio cortada (longa demais).");
  return (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
}

async function chat(system: string, user: string, json: boolean) {
  const cfg = config();
  return cfg.provider === "anthropic"
    ? chatAnthropic(cfg, system, user)
    : chatOpenAICompat(cfg, system, user, json);
}

/** Extrai o primeiro objeto JSON do texto (tolera ```json ... ``` e texto em volta). */
export function extrairJSON(texto: string): unknown {
  const semCerca = texto.replace(/```(?:json)?/gi, "");
  const ini = semCerca.indexOf("{");
  const fim = semCerca.lastIndexOf("}");
  if (ini < 0 || fim <= ini) throw new LLMError("A IA não devolveu JSON.");
  return JSON.parse(semCerca.slice(ini, fim + 1));
}

/** Pede um JSON à IA e valida com zod. Se vier inválido, tenta de novo uma vez mostrando o erro. */
export async function gerarJSON<T>(schema: z.ZodType<T>, system: string, user: string): Promise<T> {
  const sys = `${system}\n\nResponda SOMENTE com um objeto JSON válido, sem texto antes ou depois.`;
  let ultimoErro = "";
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const prompt =
      tentativa === 0
        ? user
        : `${user}\n\nSua resposta anterior era inválida (${ultimoErro}). Corrija e devolva só o JSON no formato pedido.`;
    let texto: string;
    try {
      texto = await chat(sys, prompt, true);
    } catch (e) {
      // Resposta cortada: tenta mais uma vez; erros de rede/chave sobem direto.
      if (!(e instanceof RespostaCortada) || tentativa === 1) throw e;
      ultimoErro = "a resposta foi cortada por ser longa demais; seja direto, sem texto extra";
      continue;
    }
    try {
      const parsed = schema.safeParse(extrairJSON(texto));
      if (parsed.success) return parsed.data;
      ultimoErro = parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
    } catch (e) {
      ultimoErro = e instanceof Error ? e.message : "JSON inválido";
    }
  }
  throw new LLMError(`A IA devolveu um formato inválido: ${ultimoErro}`);
}

/** Resposta de falha das server actions: com `esperar`, o aparelho espera esses segundos e tenta de novo. */
export function falhaIA(e: unknown): { ok: false; erro: string; esperar?: number } {
  if (e instanceof LimiteIA && e.esperarSegundos) return { ok: false, erro: e.message, esperar: e.esperarSegundos };
  return { ok: false, erro: mensagemDeErro(e) };
}

export function mensagemDeErro(e: unknown) {
  if (e instanceof LLMError) return e.message;
  if (e instanceof Error) return `Erro: ${e.message}`;
  return "Erro desconhecido.";
}
