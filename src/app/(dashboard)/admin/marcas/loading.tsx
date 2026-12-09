import { EncabezadoSkeleton, TablaSkeleton } from "@/components/admin/AdminSkeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoSkeleton />
      <TablaSkeleton tono="rose" columnas={6} etiqueta="Cargando marcas" />
    </div>
  );
}
