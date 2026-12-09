import { EncabezadoSkeleton, TablaSkeleton } from "@/components/admin/AdminSkeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoSkeleton />
      <TablaSkeleton tono="violet" columnas={6} filas={8} etiqueta="Cargando auditoría" />
    </div>
  );
}
