"use client";

import { Bell, BellOff } from "lucide-react";
import { ANTECEDENCIAS } from "@/lib/eventos";

/** Chips para escolher quando ser avisado de uma data. */
export function Antecedencias({
  valor,
  onChange,
  dataEvento,
  hoje,
}: {
  valor: number[];
  onChange: (v: number[]) => void;
  dataEvento?: string;
  hoje?: string;
}) {
  const faltam =
    dataEvento && hoje
      ? Math.round((new Date(`${dataEvento}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000)
      : null;

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quando avisar">
      {ANTECEDENCIAS.map(({ dias, rotulo }) => {
        const ativo = valor.includes(dias);
        const passou = faltam !== null && dias > faltam;
        return (
          <button
            key={dias}
            type="button"
            aria-pressed={ativo}
            disabled={passou && !ativo}
            onClick={() => onChange(ativo ? valor.filter((d) => d !== dias) : [...valor, dias])}
            className={`inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-[13px] font-medium transition-colors disabled:opacity-35 ${
              ativo ? "bg-primaria text-white" : "bg-preenchimento text-texto"
            }`}
          >
            {ativo ? <Bell size={12} aria-hidden /> : null}
            {rotulo}
          </button>
        );
      })}
      {valor.length === 0 && (
        <span className="inline-flex items-center gap-1 px-1 text-[13px] text-texto-2">
          <BellOff size={12} aria-hidden /> Sem lembrete
        </span>
      )}
    </div>
  );
}
