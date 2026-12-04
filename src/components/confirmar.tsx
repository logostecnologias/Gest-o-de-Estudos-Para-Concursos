"use client";

import { useId, useRef, type ReactNode } from "react";
import { Trash2 } from "lucide-react";

/**
 * Botão que pede confirmação num modal do próprio app (no lugar do confirm() do navegador).
 * Usa <dialog> nativo: prende o foco, fecha no Esc e ao clicar fora.
 */
export function BotaoConfirmar({
  children,
  className,
  disabled,
  titulo,
  texto,
  rotuloConfirmar = "Excluir",
  onConfirmar,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  titulo: string;
  texto?: string;
  rotuloConfirmar?: string;
  onConfirmar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idTexto = useId();
  const fechar = () => ref.current?.close();

  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => ref.current?.showModal()}>
        {children}
      </button>
      <dialog
        ref={ref}
        className="dialogo"
        aria-labelledby={idTitulo}
        aria-describedby={texto ? idTexto : undefined}
        onClick={(e) => {
          if (e.target === e.currentTarget) fechar();
        }}
      >
        <div className="p-6">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-[#fdeceb] text-vermelho" aria-hidden>
            <Trash2 size={20} />
          </span>
          <h2 id={idTitulo} className="mt-4 text-[19px] leading-snug font-extrabold tracking-[-0.015em] text-texto">
            {titulo}
          </h2>
          {texto && (
            <p id={idTexto} className="mt-1.5 text-[14.5px] leading-relaxed text-texto-2">
              {texto}
            </p>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-cinza" onClick={fechar} autoFocus>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-perigo-cheio"
              onClick={() => {
                fechar();
                onConfirmar();
              }}
            >
              {rotuloConfirmar}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
