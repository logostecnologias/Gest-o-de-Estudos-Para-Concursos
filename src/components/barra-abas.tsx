"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BookOpen, CircleX, House, Layers, Settings } from "lucide-react";

const ABAS = [
  { href: "/", rotulo: "Hoje", Icone: House },
  { href: "/concursos", rotulo: "Edital", Icone: BookOpen },
  { href: "/revisar", rotulo: "Revisar", Icone: Layers },
  { href: "/erros/novo", rotulo: "Errei", rotuloLongo: "Registrar erro", Icone: CircleX },
  { href: "/config", rotulo: "Ajustes", Icone: Settings },
];

function ativa(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  if (href === "/concursos") return pathname.startsWith("/concursos") || pathname.startsWith("/topicos");
  if (href === "/erros/novo") return pathname.startsWith("/erros");
  return pathname.startsWith(href);
}

export function BarraAbas({ semEstado = false, lateral }: { semEstado?: boolean; lateral?: ReactNode }) {
  return semEstado ? <Navegacao pathname={null} lateral={lateral} /> : <NavegacaoComRota lateral={lateral} />;
}

function NavegacaoComRota({ lateral }: { lateral?: ReactNode }) {
  return <Navegacao pathname={usePathname()} lateral={lateral} />;
}

function Navegacao({ pathname, lateral }: { pathname: string | null; lateral?: ReactNode }) {
  return (
    <>
      {/* Computador: abas do fichário, à esquerda da folha */}
      <nav className="menu-lateral" aria-label="Navegação principal">
        <Link href="/" className="mb-7 flex items-center gap-2.5 px-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/logo.svg" alt="" width={32} height={32} />
          <span className="text-[22px] font-extrabold tracking-[-0.03em] text-primaria">logos</span>
        </Link>
        {ABAS.map(({ href, rotulo, rotuloLongo, Icone }) => {
          const atual = ativa(pathname, href);
          return (
            <Link key={href} href={href} className="item-menu" aria-current={atual ? "page" : undefined}>
              <Icone size={19} strokeWidth={atual ? 2.3 : 2} aria-hidden />
              {rotuloLongo ?? rotulo}
            </Link>
          );
        })}
        <div className="flex min-h-0 flex-1 flex-col pr-[18px]">{lateral}</div>
      </nav>

      {/* Celular: barra de abas de vidro */}
      <nav className="barra-abas vidro" aria-label="Navegação principal">
        {ABAS.map(({ href, rotulo, Icone }) => {
          const atual = ativa(pathname, href);
          return (
            <Link key={href} href={href} className="aba" aria-current={atual ? "page" : undefined}>
              <Icone size={21} strokeWidth={atual ? 2.1 : 1.8} aria-hidden />
              {rotulo}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
