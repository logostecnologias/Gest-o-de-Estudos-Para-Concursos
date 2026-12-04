/**
 * Logo do EstudAÍ: "estudAI" escrito à mão em caneta azul. O "AI" vem em
 * maiúsculas (a IA do nome) e o acento do "Í" é um visto verde de aprovado.
 * Estilos em globals.css (.logo-estudai).
 */
export function Logo({ tamanho = 32, className = "" }: { tamanho?: number; className?: string }) {
  return (
    <span role="img" aria-label="EstudAÍ" className={`logo-estudai ${className}`} style={{ fontSize: tamanho }}>
      <span aria-hidden>
        estudA
        <span className="logo-i">
          I
          <svg viewBox="0 0 40 34" aria-hidden>
            <path d="M4 19 C 8 21, 11 24, 14 28 C 19 18, 26 10, 37 4" />
          </svg>
        </span>
      </span>
    </span>
  );
}
