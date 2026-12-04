/**
 * Logo do EstudAÍ: "estudaí" escrito à mão em caneta azul, com o acento do
 * "í" virando um visto verde de aprovado. O "ı" (i sem pingo) recebe o visto
 * por cima. Estilos em globals.css (.logo-estudai).
 */
export function Logo({ tamanho = 32, className = "" }: { tamanho?: number; className?: string }) {
  return (
    <span role="img" aria-label="EstudAÍ" className={`logo-estudai ${className}`} style={{ fontSize: tamanho }}>
      <span aria-hidden>
        estuda
        <span className="logo-i">
          ı
          <svg viewBox="0 0 40 34" aria-hidden>
            <path d="M4 19 C 8 21, 11 24, 14 28 C 19 18, 26 10, 37 4" />
          </svg>
        </span>
      </span>
    </span>
  );
}
