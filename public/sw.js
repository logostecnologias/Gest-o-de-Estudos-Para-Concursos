// Service worker do LOGOS: recebe push e abre a tela certa ao tocar.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let dados = { title: "LOGOS", body: "Hora de estudar.", url: "/" };
  // Só http(s): nada de javascript:, data: etc., mesmo que o servidor mande.
  const linkSeguro = (l) => {
    try {
      const u = new URL(l);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch {
      return null;
    }
  };
  try {
    if (event.data) dados = { ...dados, ...event.data.json() };
  } catch {
    if (event.data) dados.body = event.data.text();
  }
  const site = dados.site ? linkSeguro(dados.site) : null;
  event.waitUntil(
    self.registration.showNotification(dados.title, {
      actions: site ? [{ action: "site", title: "Abrir site" }] : [],
      body: dados.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: dados.tag || "logos",
      renotify: true,
      data: { url: dados.url || "/", site },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Botão "Abrir site": abre o site oficial (já validado no push) numa janela nova.
  if (event.action === "site" && event.notification.data?.site) {
    event.waitUntil(self.clients.openWindow(event.notification.data.site));
    return;
  }
  // Tocar na notificação abre só telas do próprio LOGOS.
  const alvo = new URL(event.notification.data?.url || "/", self.location.origin);
  const destino = alvo.origin === self.location.origin ? alvo.href : self.location.origin + "/";
  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const j of janelas) {
        if (new URL(j.url).origin === self.location.origin) {
          await j.focus();
          if ("navigate" in j) await j.navigate(destino);
          return;
        }
      }
      await self.clients.openWindow(destino);
    })(),
  );
});
