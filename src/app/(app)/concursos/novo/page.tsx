import { Cabecalho } from "@/components/ui";
import { Assistente } from "./assistente";

export const metadata = { title: "Novo edital" };
// Organizar um edital grande chama a IA várias vezes.
export const maxDuration = 60;

export default function NovoConcursoPage() {
  return (
    <main className="tela">
      <Cabecalho titulo="Novo edital" voltar={{ href: "/concursos", rotulo: "Edital" }} />
      <Assistente />
    </main>
  );
}
