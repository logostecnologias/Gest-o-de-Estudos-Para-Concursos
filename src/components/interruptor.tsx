"use client";

/** Interruptor estilo iOS */
export function Interruptor({ ligado, onChange, rotulo }: { ligado: boolean; onChange: (v: boolean) => void; rotulo?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      onClick={() => onChange(!ligado)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${ligado ? "bg-primaria" : "bg-preenchimento"}`}
    >
      <span
        className={`absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16)] transition-transform duration-200 ${
          ligado ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}
