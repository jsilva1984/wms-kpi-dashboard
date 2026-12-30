import { EncabezadoSkeleton, TablaSkeleton } from "@/components/admin/AdminSkeletons";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoSkeleton />
      <TablaSkeleton etiqueta="Cargando el alta de usuarios" />
    </div>
  );
}
