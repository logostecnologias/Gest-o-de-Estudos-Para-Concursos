-- LOGOS: esquema inicial
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run.

-- Concurso que o estudante está preparando
create table public.concursos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nome text not null,
  cargo text,
  banca text,
  data_prova date,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.disciplinas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  concurso_id uuid not null references public.concursos on delete cascade,
  nome text not null,
  peso numeric not null default 1,
  ordem int not null default 0
);
create index on public.disciplinas (concurso_id);

create table public.topicos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  disciplina_id uuid not null references public.disciplinas on delete cascade,
  nome text not null,
  ordem int not null default 0,
  status text not null default 'pendente' check (status in ('pendente', 'estudado')),
  estudado_em timestamptz
);
create index on public.topicos (disciplina_id);

-- Erros em questões resolvidas em qualquer lugar (QConcursos, TEC, PDF da banca...)
create table public.erros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  topico_id uuid not null references public.topicos on delete cascade,
  fonte text,
  enunciado text,
  minha_resposta text,
  resposta_correta text,
  motivo text check (motivo in ('nao_sabia', 'confundi', 'desatencao', 'interpretacao', 'outro')),
  observacao text,
  created_at timestamptz not null default now()
);
create index on public.erros (user_id, created_at desc);
create index on public.erros (topico_id);

-- Flashcards e perguntas de recuperação ativa, agendados pelo FSRS
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  topico_id uuid not null references public.topicos on delete cascade,
  erro_id uuid references public.erros on delete set null,
  tipo text not null default 'flashcard' check (tipo in ('flashcard', 'pergunta')),
  origem text not null default 'manual' check (origem in ('ia', 'manual', 'erro')),
  frente text not null,
  verso text not null,
  -- estado FSRS (ts-fsrs)
  due timestamptz not null default now(),
  stability double precision not null default 0,
  difficulty double precision not null default 0,
  elapsed_days int not null default 0,
  scheduled_days int not null default 0,
  learning_steps int not null default 0,
  reps int not null default 0,
  lapses int not null default 0,
  state smallint not null default 0, -- 0 novo, 1 aprendendo, 2 revisão, 3 reaprendendo
  last_review timestamptz,
  created_at timestamptz not null default now()
);
create index on public.cards (user_id, due);
create index on public.cards (topico_id);

create table public.review_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id uuid not null references public.cards on delete cascade,
  topico_id uuid references public.topicos on delete cascade,
  rating smallint not null, -- 1 errei, 2 difícil, 3 bom, 4 fácil
  state smallint not null,
  due timestamptz not null,
  stability double precision not null,
  difficulty double precision not null,
  elapsed_days int not null,
  last_elapsed_days int not null,
  scheduled_days int not null,
  learning_steps int not null,
  review timestamptz not null,
  resposta_digitada text
);
create index on public.review_logs (user_id, review desc);
create index on public.review_logs (topico_id);

create table public.preferencias (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  timezone text not null default 'America/Fortaleza',
  hora_lembrete smallint not null default 19 check (hora_lembrete between 0 and 23),
  notificacoes_ativas boolean not null default true,
  novos_por_dia int not null default 20 check (novos_por_dia between 0 and 500),
  ultimo_lembrete date
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);

-- Datas do edital (inscrição, isenção, pagamento, prova, resultado...) com lembretes
create table public.eventos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  concurso_id uuid not null references public.concursos on delete cascade,
  titulo text not null,
  tipo text not null default 'outro'
    check (tipo in ('inscricao_inicio', 'inscricao_fim', 'isencao', 'pagamento', 'prova', 'resultado', 'recurso', 'outro')),
  data date not null,
  -- avisar N dias antes (0 = no dia). Vazio = sem lembrete.
  lembrar_dias int[] not null default '{1,0}',
  -- quais antecedências já foram avisadas (evita repetir)
  avisos_enviados int[] not null default '{}',
  origem text not null default 'manual' check (origem in ('edital', 'manual')),
  created_at timestamptz not null default now()
);
create index on public.eventos (user_id, data);
create index on public.eventos (concurso_id);

-- Segurança: cada usuário só enxerga e altera as próprias linhas.
do $$
declare t text;
begin
  foreach t in array array['concursos','disciplinas','topicos','erros','cards','review_logs','preferencias','push_subscriptions','eventos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy dono on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end $$;
