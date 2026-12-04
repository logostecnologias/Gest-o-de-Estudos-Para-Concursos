import { Suspense } from "react";
import { BarraAbas } from "@/components/barra-abas";
import { PainelLateral } from "@/components/painel-lateral";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <div className="area-app">
        <div className="folha papel">
          <div className="furos" aria-hidden>
            <i />
            <i />
            <i />
          </div>
          {children}
        </div>
      </div>
      <Suspense fallback={<BarraAbas semEstado />}>
        <BarraAbas
          lateral={
            <Suspense fallback={null}>
              <PainelLateral />
            </Suspense>
          }
        />
      </Suspense>
    </>
  );
}
