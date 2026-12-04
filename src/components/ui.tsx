import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export function Cabecalho({
  titulo,
  subtitulo,
  voltar,
  acao,
}: {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  voltar?: { href: string; rotulo: string };
  acao?: ReactNode;
}) {
  return (
    <header className="mb-6">
      {(voltar || acao) && (
        <div className="-mx-2 mb-2 flex min-h-11 items-center justify-between">
          {voltar ? (
            <Link href={voltar.href} className="btn-texto inline-flex items-center gap-0.5 rounded-xl">
              <ChevronLeft size={24} strokeWidth={2.2} aria-hidden className="-ml-1" />
              {voltar.rotulo}
            </Link>
          ) : (
            <span />
          )}
          {acao}
        </div>
      )}
      <h1 className="titulo-grande">{titulo}</h1>
      {subtitulo && <p className="subtitulo">{subtitulo}</p>}
    </header>
  );
}

/** Linha clicável de lista agrupada, com seta de navegação. */
export function LinhaLink({
  href,
  children,
  detalhe,
  icone,
}: {
  href: string;
  children: ReactNode;
  detalhe?: ReactNode;
  icone?: ReactNode;
}) {
  return (
    <Link href={href} className="linha linha-toque">
      {icone}
      <div className="min-w-0 flex-1">{children}</div>
      {detalhe && <span className="shrink-0 text-[15px] text-texto-2">{detalhe}</span>}
      <ChevronRight size={18} className="shrink-0 text-texto-3" aria-hidden />
    </Link>
  );
}

export function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <div className="grupo entrar px-6 py-10 text-center">
      <p className="text-[21px] font-extrabold tracking-[-0.02em] text-primaria">{titulo}</p>
      <p className="mx-auto mt-2 max-w-xs text-[15px] text-texto-2">{texto}</p>
      {acao && <div className="mt-6">{acao}</div>}
    </div>
  );
}

export function Barra({ valor, cor = "var(--primaria)" }: { valor: number; cor?: string }) {
  const pct = Math.max(0, Math.min(100, valor * 100));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-preenchimento" aria-hidden>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: cor }} />
    </div>
  );
}

export function Esqueleto({ linhas = 3 }: { linhas?: number }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando">
      <div className="h-40 animate-pulse rounded-[22px] bg-superficie" />
      <div className="grupo">
        {Array.from({ length: linhas }).map((_, i) => (
          <div key={i} className="linha">
            <div className="h-4 w-2/3 animate-pulse rounded-full bg-preenchimento" />
          </div>
        ))}
      </div>
    </div>
  );
}

const fmtCurta = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtLonga = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "AAAA-MM-DD" → "12 de jan." */
export function dataCurta(dia: string) {
  return fmtCurta.format(new Date(`${dia}T12:00:00Z`));
}
export function dataLonga(dia: string) {
  return fmtLonga.format(new Date(`${dia}T12:00:00Z`));
}

export function faltamTexto(dias: number) {
  if (dias === 0) return "hoje";
  if (dias === 1) return "amanhã";
  if (dias < 0) return dias === -1 ? "ontem" : `há ${-dias} dias`;
  return `em ${dias} dias`;
}
