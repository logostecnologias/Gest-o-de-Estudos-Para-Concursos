// Gera as chaves de notificação (VAPID) e o segredo do cron. Uso: npm run chaves
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`# Cole no .env.local e nas variáveis de ambiente da Vercel
NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}
VAPID_PRIVATE_KEY=${privateKey}
CRON_SECRET=${randomBytes(24).toString("hex")}`);
