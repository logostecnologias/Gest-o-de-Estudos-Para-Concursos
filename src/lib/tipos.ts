import type { EstadoFSRS } from "@/lib/fsrs";

export type Concurso = {
  id: string;
  nome: string;
  cargo: string | null;
  banca: string | null;
  data_prova: string | null;
  /** Site oficial do concurso (http/https). */
  link: string | null;
  ativo: boolean;
  created_at: string;
};

export type Disciplina = {
  id: string;
  concurso_id: string;
  nome: string;
  peso: number;
  ordem: number;
};

export type Topico = {
  id: string;
  disciplina_id: string;
  nome: string;
  ordem: number;
  status: "pendente" | "estudado";
  estudado_em: string | null;
};

export type CardRow = EstadoFSRS & {
  id: string;
  topico_id: string;
  erro_id: string | null;
  tipo: "flashcard" | "pergunta";
  origem: "ia" | "manual" | "erro";
  frente: string;
  verso: string;
  created_at: string;
};

export type Erro = {
  id: string;
  topico_id: string;
  fonte: string | null;
  enunciado: string | null;
  minha_resposta: string | null;
  resposta_correta: string | null;
  motivo: "nao_sabia" | "confundi" | "desatencao" | "interpretacao" | "outro" | null;
  observacao: string | null;
  created_at: string;
};

export type Preferencias = {
  user_id: string;
  timezone: string;
  hora_lembrete: number;
  notificacoes_ativas: boolean;
  novos_por_dia: number;
  ultimo_lembrete: string | null;
};

export type Evento = {
  id: string;
  concurso_id: string;
  titulo: string;
  tipo: import("@/lib/eventos").TipoEvento;
  data: string;
  lembrar_dias: number[];
  avisos_enviados: number[];
  origem: "edital" | "manual";
  /** Link específico desta etapa; sem ele vale o site do concurso. */
  link: string | null;
};

export const MOTIVOS_ERRO: { valor: NonNullable<Erro["motivo"]>; rotulo: string }[] = [
  { valor: "nao_sabia", rotulo: "Não sabia o conteúdo" },
  { valor: "confundi", rotulo: "Confundi conceitos" },
  { valor: "interpretacao", rotulo: "Interpretei errado" },
  { valor: "desatencao", rotulo: "Desatenção" },
  { valor: "outro", rotulo: "Outro" },
];
