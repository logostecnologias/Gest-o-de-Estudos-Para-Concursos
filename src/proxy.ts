import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLICAS = ["/login", "/auth", "/api/cron"];

const AVISO_CONFIG = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EstudAÍ · falta configurar</title>
<body style="font-family:-apple-system,system-ui,sans-serif;background:#f2f2f7;color:#1c1c1e;margin:0;padding:40px 16px">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:22px;padding:28px">
<h1 style="font-size:28px;margin:0 0 8px">Falta conectar o Supabase</h1>
<p style="color:#6e6e73">O app não achou as chaves do banco. Para resolver:</p>
<ol style="line-height:1.7">
<li>Abra o arquivo <b>.env.local</b> na pasta do projeto (se não existir, copie o <b>.env.example</b> com esse nome).</li>
<li>Troque os valores de exemplo de <b>NEXT_PUBLIC_SUPABASE_URL</b> e <b>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</b> pelos do seu projeto (Supabase → Project Settings → API Keys).</li>
<li>Pare o servidor (Ctrl+C) e rode <b>npm run dev</b> de novo.</li>
</ol>
<p style="color:#6e6e73">O passo a passo completo está em <b>docs/SETUP.md</b>.</p>
</div></body></html>`;

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !chave || url.includes("SEU-PROJETO") || chave.endsWith("...")) {
    return new NextResponse(AVISO_CONFIG, {
      status: 503,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  const supabase = createServerClient(
    url,
    chave,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list, headers) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  // Renova a sessão e valida o token.
  const { data } = await supabase.auth.getClaims();
  const logado = !!data?.claims;
  const path = request.nextUrl.pathname;
  const publica = PUBLICAS.some((p) => path === p || path.startsWith(p + "/"));

  if (!logado && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (logado && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|.*\\.(?:png|svg|ico|webp|jpg)$).*)",
  ],
};
