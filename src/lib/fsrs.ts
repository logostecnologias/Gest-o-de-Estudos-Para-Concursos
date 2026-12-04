// Repetição espaçada com FSRS (mesmo algoritmo do Anki moderno).
// Puro: roda no servidor (fonte da verdade) e no navegador (prévia dos intervalos).
import { fsrs, Rating, type Card, type Grade } from "ts-fsrs";

export { Rating };
export type { Grade };

export const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: true, maximum_interval: 365 });

export type EstadoFSRS = {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: string | null;
};

export function paraCardFSRS(e: EstadoFSRS): Card {
  return {
    due: new Date(e.due),
    stability: e.stability,
    difficulty: e.difficulty,
    elapsed_days: e.elapsed_days,
    scheduled_days: e.scheduled_days,
    learning_steps: e.learning_steps,
    reps: e.reps,
    lapses: e.lapses,
    state: e.state,
    last_review: e.last_review ? new Date(e.last_review) : undefined,
  };
}

export function deCardFSRS(c: Card): EstadoFSRS {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review ? c.last_review.toISOString() : null,
  };
}

export const NOTAS: { grade: Grade; rotulo: string; cor: string }[] = [
  { grade: Rating.Again, rotulo: "Errei", cor: "text-vermelho" },
  { grade: Rating.Hard, rotulo: "Difícil", cor: "text-laranja" },
  { grade: Rating.Good, rotulo: "Bom", cor: "text-verde" },
  { grade: Rating.Easy, rotulo: "Fácil", cor: "text-primaria" },
];

/** "8 min", "3 h", "4 d", "2 m" */
export function formatarIntervalo(de: Date, ate: Date) {
  const min = Math.max(1, Math.round((ate.getTime() - de.getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d} d`;
  const m = Math.round(d / 30);
  if (m < 12) return `${m} m`;
  return `${(d / 365).toFixed(1)} a`;
}
