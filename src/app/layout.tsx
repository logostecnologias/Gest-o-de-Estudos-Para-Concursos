import type { Metadata, Viewport } from "next";
import { Gabarito, Kalam } from "next/font/google";
import { RegistrarSW } from "@/components/registrar-sw";
import "./globals.css";

const gabarito = Gabarito({ variable: "--font-gabarito", subsets: ["latin"] });
const kalam = Kalam({ variable: "--font-kalam", weight: ["400", "700"], subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "EstudAÍ", template: "%s · EstudAÍ" },
  description: "Seu edital vira um plano de estudo: revisão espaçada, erros que viram revisão e lembretes.",
  applicationName: "EstudAÍ",
  appleWebApp: { capable: true, title: "EstudAÍ", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fdfdfb",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${gabarito.variable} ${kalam.variable} antialiased`}>
      <body className="min-h-dvh">
        {children}
        <RegistrarSW />
      </body>
    </html>
  );
}
