// Links oficiais do concurso (servidor e navegador).
//
// Travas de segurança, porque um link errado de inscrição pode levar o aluno a golpe:
//  1. Só http/https, sem usuário/senha embutidos, sem IP, localhost ou domínio internacionalizado (xn--).
//  2. Links lidos pela IA só valem se estiverem ESCRITOS no edital (ver linksDoTexto/chaveLink).
//  3. Todo link é normalizado de novo antes de ser exibido ou aberto.

// Endereços como aparecem em editais: com protocolo, com "www." ou domínio .br sem prefixo.
// Não pega e-mails (o "@" antes impede).
const RE_LINK =
  /(?<![@\w.\/-])(?:https?:\/\/[^\s<>"'()[\]{}]+|www\.[^\s<>"'()[\]{}]+|[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:gov|org|com|edu|jus|mp|leg|net|def|mil)\.br(?:\/[^\s<>"'()[\]{}]*)?)/gi;

/** Devolve o link em forma segura e canônica (https://…), ou null se não for um link aceitável. */
export function normalizarLink(bruto: string | null | undefined): string | null {
  let s = (bruto ?? "").trim().replace(/[.,;:!?»"'”’]+$/, "");
  if (!s || s.length > 500 || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (
    !host.includes(".") ||
    host.startsWith("[") ||
    /^[\d.]+$/.test(host) ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.includes("xn--")
  )
    return null;
  u.hash = "";
  return u.toString();
}

/** Identidade de um link para comparar (ignora protocolo, "www.", maiúsculas e "/" final). */
export function chaveLink(link: string) {
  const u = new URL(link);
  return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
}

/** Domínio para mostrar ao aluno onde o link leva (ex.: concursosfcc.com.br). */
export function dominio(link: string) {
  return new URL(link).hostname.replace(/^www\./, "");
}

/** Links escritos no texto, normalizados, com quantas vezes aparecem (mais citados primeiro). */
export function linksDoTexto(texto: string) {
  const contagem = new Map<string, { link: string; vezes: number }>();
  for (const m of texto.matchAll(RE_LINK)) {
    const link = normalizarLink(m[0]);
    if (!link) continue;
    const k = chaveLink(link);
    const atual = contagem.get(k);
    if (atual) atual.vezes++;
    else contagem.set(k, { link, vezes: 1 });
  }
  return [...contagem.values()].sort((a, b) => b.vezes - a.vezes);
}

/**
 * Aceita um link sugerido pela IA só se ele estiver escrito no texto do edital.
 * Devolve a forma normalizada do PRÓPRIO edital (não a da IA).
 */
export function linkDoEdital(sugerido: string | null | undefined, texto: string) {
  const n = normalizarLink(sugerido);
  if (!n) return null;
  const k = chaveLink(n);
  return linksDoTexto(texto).find((l) => chaveLink(l.link) === k)?.link ?? null;
}
