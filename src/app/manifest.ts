import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EstudAÍ: estudo para concursos",
    short_name: "EstudAÍ",
    description: "Seu edital vira um plano de estudo, com revisão espaçada e lembretes.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fdfdfb",
    theme_color: "#fdfdfb",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Revisar", url: "/revisar" },
      { name: "Registrar erro", url: "/erros/novo" },
    ],
  };
}
