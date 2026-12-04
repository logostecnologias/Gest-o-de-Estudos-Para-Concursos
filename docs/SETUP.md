# Colocando o LOGOS no ar

Leva uns 20 minutos. Você vai precisar de contas gratuitas no **Supabase**, na **Vercel** e no **Groq** (ou outro provedor de IA).

## 1. Supabase (banco de dados e login)

1. Em [supabase.com](https://supabase.com), crie um projeto. Escolha a região **South America (São Paulo)**.
2. Abra **SQL Editor → New query**, cole todo o conteúdo de [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) e clique em **Run**. Depois, numa nova query, faça o mesmo com [`supabase/migrations/0002_links.sql`](../supabase/migrations/0002_links.sql).
3. Em **Project Settings → API Keys**, copie:
   - a **Publishable key** (`sb_publishable_...`)
   - a **Secret key** (`sb_secret_...`)
   - e a **URL** do projeto (em **Project Settings → Data API**).
4. Uso pessoal: em **Authentication → Sign In / Providers → Email**, desligue **Confirm email** para não precisar confirmar o cadastro por e-mail. Se for abrir para outras pessoas, deixe ligado e faça o passo 6.3.

## 2. Chave da IA

Crie uma chave em [console.groq.com/keys](https://console.groq.com/keys). Escolha o modelo em [console.groq.com/docs/models](https://console.groq.com/docs/models). Prefira um modelo grande, porque ele organiza melhor o edital.

Para trocar de provedor, basta mudar `LLM_PROVIDER`, `LLM_API_KEY` e `LLM_MODEL`. Aceita `groq`, `openai`, `openrouter`, `gemini`, `deepseek`, `ollama`, `anthropic` e `custom` (qualquer API no formato da OpenAI, com `LLM_BASE_URL`).

## 3. Rodar no computador

```bash
npm install
npm run chaves          # gera as chaves de notificação e o segredo do cron
cp .env.example .env.local
# preencha o .env.local com tudo acima
npm run dev
```

Abra http://localhost:3000, crie sua conta e envie o edital.

## 4. Publicar na Vercel

As notificações só chegam ao celular com o app publicado, porque o push exige HTTPS.

```bash
npx vercel            # na primeira vez, faz login e cria o projeto
npx vercel --prod
```

Em **Vercel → seu projeto → Settings → Environment Variables**, cadastre as mesmas variáveis do `.env.local` e rode `npx vercel --prod` de novo.

## 5. Lembretes de hora em hora (cron no Supabase)

O plano gratuito da Vercel só roda cron uma vez por dia. Por isso quem chama os lembretes de hora em hora é o Supabase.

1. Em **Database → Extensions**, ative **pg_cron** e **pg_net**.
2. No **SQL Editor**, rode (troque a URL e o segredo pelo seu `CRON_SECRET`):

```sql
select cron.schedule(
  'logos-lembretes',
  '0 * * * *',
  $$
  select net.http_get(
    url := 'https://SEU-APP.vercel.app/api/cron/lembretes',
    headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
  );
  $$
);
```

A cada hora, o LOGOS manda, no horário que você escolheu em **Ajustes**:
- os avisos das datas do edital (por exemplo, 7 dias antes, 1 dia antes e no dia da prova);
- um lembrete de estudo por dia, com o número de cards para revisar.

Para conferir se rodou: `select * from cron.job_run_details order by start_time desc limit 5;`

## 6. Instalar no celular

1. **iPhone:** abra o endereço no **Safari**, toque em **Compartilhar → Adicionar à Tela de Início** e depois abra o LOGOS pelo ícone. Sem isso o iPhone não entrega notificações.
2. **Android:** no Chrome, toque em **Instalar app**.
3. Em **Ajustes**, ative as notificações e toque em **Enviar notificação de teste**.
4. Se deixou a confirmação de e-mail ligada, em **Supabase → Authentication → URL Configuration** coloque o endereço da Vercel em **Site URL** e adicione `https://SEU-APP.vercel.app/auth/callback` em **Redirect URLs**.

## Como o LOGOS decide o próximo passo

- **Revisão primeiro:** os cards vencidos aparecem antes de qualquer conteúdo novo. É a repetição espaçada (FSRS, o mesmo algoritmo do Anki).
- **Intercalação:** o próximo tópico vem da disciplina que está há mais tempo sem estudo novo. No empate, ganha a de maior peso no edital.
- **Erros viram revisão:** cada erro registrado gera cards sobre o conceito que faltou e entra nos pontos fracos.
- **Projeção:** com o seu ritmo das últimas 2 semanas, o app mostra se você fecha o edital com 2 semanas de folga antes da prova.
