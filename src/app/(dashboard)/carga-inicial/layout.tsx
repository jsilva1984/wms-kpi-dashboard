import { ActualizarSimpleBarra } from "@/components/ingesta/ActualizarSimpleBarra";
import { CARGA_INICIAL_API } from "@/schemas/carga-inicial/carga-inicial";

export default function CargaInicialLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ActualizarSimpleBarra
        modulo="carga_inicial"
        endpoint={CARGA_INICIAL_API.actualizar}
        descripcion="Lee del WMS todos los pedidos CI_<marca>_<temporada> (≈ 20–35 s por pedido; en total 1 a 3 min)"
      />
      {children}
    </div>
  );
}
