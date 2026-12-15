import { ActualizarDespachoBarra } from "@/components/despacho/ActualizarDespachoBarra";

export default function PendienteDespachoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ActualizarDespachoBarra />
      {children}
    </div>
  );
}
