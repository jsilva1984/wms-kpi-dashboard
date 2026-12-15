import { ActualizarSimpleBarra } from "@/components/ingesta/ActualizarSimpleBarra";
import { REMANENTES_API } from "@/schemas/remanentes/remanentes";

export default function RemanentesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ActualizarSimpleBarra
        modulo="remanentes"
        endpoint={REMANENTES_API.actualizar}
        descripcion="Lee del WMS los pedidos con REMA en el nombre y los cargados a mano (≈ 20–35 s por pedido; en total 1 a 3 min)"
      />
      {children}
    </div>
  );
}
