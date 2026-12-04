import { createClient } from "@/lib/supabase/server";

/**
 * Lê o texto de um PDF no servidor.
 * Plano B do assistente: o PDF é lido no navegador, mas alguns (Safari do iPhone, navegadores antigos,
 * pouca memória) não conseguem rodar o leitor. Aí o arquivo vem para cá.
 */
export const maxDuration = 60;

// A Vercel aceita até ~4,5 MB no corpo da requisição.
const LIMITE = 4_400_000;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return Response.json({ erro: "Faça login de novo." }, { status: 401 });

  const tamanho = Number(request.headers.get("content-length") ?? 0);
  if (tamanho > LIMITE) return Response.json({ erro: "grande" }, { status: 413 });

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > LIMITE) return Response.json({ erro: "grande" }, { status: 413 });
  if (!ehPDF(bytes)) return Response.json({ erro: "nao_pdf" }, { status: 415 });

  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    return Response.json({ texto: (text as string[]).join("\n\n") });
  } catch (e) {
    const nome = (e as { name?: string }).name ?? "";
    if (nome === "PasswordException") return Response.json({ erro: "senha" }, { status: 422 });
    console.error("Falha ao ler PDF no servidor", e);
    return Response.json({ erro: "invalido" }, { status: 422 });
  }
}

/** Arquivo PDF de verdade começa com "%PDF" (às vezes depois de alguns bytes de lixo). */
function ehPDF(b: Uint8Array) {
  const inicio = new TextDecoder("latin1").decode(b.subarray(0, 1024));
  return inicio.includes("%PDF");
}
