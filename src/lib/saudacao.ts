// Saudação do topo da tela Hoje: muda com a hora, o dia da semana e o momento do estudante.
// A escolha é fixa por dia e faixa de horário (não troca a cada recarga).

export type ContextoSaudacao = {
  hoje: string; // AAAA-MM-DD local
  hora: number; // 0–23 local
  diaSemana: number; // 0 = domingo
  diasSemEstudar: number | null; // dias desde a última atividade (null = nunca estudou)
  seq: number;
  melhor: number;
  estudouHoje: boolean;
  diasProva: number | null;
  semTarefas: boolean;
  cumprida: boolean;
  comecou: boolean; // já fez algo da missão hoje
};

function sortear<T>(lista: T[], semente: string): T {
  let h = 0;
  for (let i = 0; i < semente.length; i++) h = (h * 31 + semente.charCodeAt(i)) >>> 0;
  return lista[h % lista.length];
}

function faixa(hora: number) {
  if (hora < 5) return "madrugada";
  if (hora < 7) return "cedo";
  if (hora < 12) return "manha";
  if (hora < 14) return "almoco";
  if (hora < 18) return "tarde";
  if (hora < 22) return "noite";
  return "tarde-da-noite";
}

const POR_FAIXA: Record<ReturnType<typeof faixa>, string[]> = {
  madrugada: ["Estudando de madrugada?", "A madrugada é sua.", "Coruja de plantão!", "O mundo dorme, você estuda."],
  cedo: ["Bora madrugar!", "Madrugou, hein?", "Acordou cedo!", "Bom dia, cedinho!"],
  manha: ["Bom dia!", "Bom dia! Café na mão?", "Bom dia, bora?", "Bom dia! Hoje rende."],
  almoco: ["Boa tarde!", "Almoçou? Então bora.", "Boa tarde! Pausa do almoço?"],
  tarde: ["Boa tarde!", "Boa tarde! Bora render.", "Opa, boa tarde!"],
  noite: ["Boa noite!", "Boa noite! Ainda dá tempo.", "Chegou a hora do estudo."],
  "tarde-da-noite": ["Boa noite!", "Saideira de estudo?", "Fechando a noite estudando?", "Ainda de pé?"],
};

/** Devolve a frase completa do título: saudação + situação do dia. */
export function tituloHoje(c: ContextoSaudacao): string {
  const f = faixa(c.hora);
  const semente = `${c.hoje}-${f}`;

  // Situação do dia
  let situacao = c.semTarefas
    ? "Vamos montar seu plano?"
    : c.cumprida
      ? "Missão de hoje cumprida."
      : c.comecou
        ? "Falta pouco para fechar o dia."
        : c.hora < 5
          ? "Que tal uma revisão rápida?"
          : c.hora >= 18
            ? "Ainda dá tempo de fechar o dia."
            : c.hora >= 12
              ? "Bora estudar?"
              : "Bora começar o dia?";

  // Volta depois de um tempo sumido: acolhe antes de cobrar
  if (c.diasSemEstudar !== null && c.diasSemEstudar >= 3 && !c.estudouHoje) {
    const ola =
      c.diasSemEstudar >= 7
        ? sortear(["Quanto tempo!", "Olha quem voltou!", "Sumiu, hein?"], semente)
        : sortear(["Quanto tempo!", "Que bom te ver!", "Opa, voltou!"], semente);
    return `${ola} ${c.semTarefas ? situacao : "Vamos retomar com calma?"}`;
  }

  // Pool do horário + extras do momento
  const pool = [...POR_FAIXA[f]];
  const dia = f !== "madrugada" && f !== "tarde-da-noite";
  if (dia && c.diaSemana === 1 && c.hora < 14) pool.push("Semana nova, foco novo!", "Bora começar a semana?");
  if (dia && c.diaSemana === 5) pool.push("Sextou! Mas antes, estudo.", "Sextou com estudo!");
  if (dia && (c.diaSemana === 0 || c.diaSemana === 6)) pool.push("Estudando no fim de semana? Respeito.", "Fim de semana também conta!");
  if (c.seq >= 3 && c.seq >= c.melhor) pool.push(`${c.seq} dias seguidos. Que fase!`, "Tá voando!");
  else if (c.seq >= 5) pool.push(`${c.seq} dias seguidos!`, "Constância é tudo!");

  let ola = sortear(pool, semente);

  // Reta final pesa mais que o resto
  if (c.diasProva !== null && c.diasProva > 0 && c.diasProva <= 7) {
    ola = c.diasProva === 1 ? "A prova é amanhã!" : sortear([`Reta final: ${c.diasProva} dias!`, "Reta final!"], semente);
    if (c.diasProva === 1 && !c.cumprida) situacao = "Revisão leve e cama cedo.";
  }

  // Evita "Bora... Bora..." e frases repetidas
  if (/bora|começar/i.test(ola) && situacao.startsWith("Bora")) situacao = "A primeira tarefa está logo abaixo.";
  if (/ainda dá tempo/i.test(ola) && situacao.startsWith("Ainda dá tempo")) situacao = "Vamos fechar o dia?";

  return `${ola} ${situacao}`;
}
