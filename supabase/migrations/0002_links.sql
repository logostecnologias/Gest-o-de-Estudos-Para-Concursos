-- Links oficiais: site do concurso e, quando o edital traz, o link específico de uma data.
-- Só endereços http(s); o app ainda valida cada link antes de salvar e antes de exibir.

alter table public.concursos
  add column if not exists link text
    check (link is null or (link ~ '^https?://' and length(link) <= 500));

alter table public.eventos
  add column if not exists link text
    check (link is null or (link ~ '^https?://' and length(link) <= 500));
