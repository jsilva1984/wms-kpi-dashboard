import { EncabezadoSkeleton, TablaSkeleton } from "@/components/admin/AdminSkeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoSkeleton />
      <TablaSkeleton filas={9} columnas={4} etiqueta="Cargando el traspaso" />
    </div>
  );
}
