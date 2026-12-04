# LOGOS

PWA de estudo para concursos. O edital vira um plano: disciplinas e tópicos, revisão espaçada (FSRS), erros de questões que viram revisão direcionada, datas do edital com lembretes e notificações push.

Para colocar no ar, veja [docs/SETUP.md](docs/SETUP.md).

## Estrutura

| Onde | O quê |
| --- | --- |
| `src/app/(app)` | Telas: Hoje, Edital, Tópico, Revisar, Errei, Ajustes |
| `src/app/actions` | Server Actions (concurso, cards, erros, ajustes) |
| `src/app/api/cron/lembretes` | Lembretes de estudo e avisos das datas do edital |
| `src/lib/plano.ts` | Motor do próximo passo: intercalação, pontos fracos, projeção |
| `src/lib/fsrs.ts` | Repetição espaçada |
| `src/lib/llm` | IA plugável (Groq, OpenAI, Gemini, Claude…) e prompts |
| `src/lib/edital.ts`, `eventos.ts` | Leitura do PDF, divisão do edital, cronograma |
| `supabase/migrations` | Esquema do banco com RLS |
| `public/sw.js` | Service worker (push) |

Stack: Next.js 16 (Cache Components), Supabase, Tailwind v4, ts-fsrs, web-push.
