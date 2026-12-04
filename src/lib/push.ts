import "server-only";
import { sendNotification } from "web-push";

export type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string };
export type Notificacao = {
  title: string;
  body: string;
  url: string;
  tag?: string;
  /** Site oficial (já validado): vira o botão "Abrir site" da notificação. */
  site?: string;
};

function vapid() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:contato@example.com";
  if (!publicKey || !privateKey) throw new Error("Configure NEXT_PUBLIC_VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.");
  return { subject, publicKey, privateKey };
}

/** Envia para todas as inscrições; devolve os ids que expiraram (para apagar). */
export async function enviarPush(inscricoes: Inscricao[], n: Notificacao) {
  const vapidDetails = vapid();
  const expiradas: string[] = [];
  let enviadas = 0;
  await Promise.all(
    inscricoes.map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(n),
          { vapidDetails, TTL: 60 * 60 * 6 },
        );
        enviadas++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) expiradas.push(s.id);
        else console.error("Falha no push", status, e);
      }
    }),
  );
  return { enviadas, expiradas };
}
