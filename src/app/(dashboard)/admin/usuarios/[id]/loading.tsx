import { EncabezadoSkeleton } from "@/components/admin/AdminSkeletons";
import { MatrizPermisosSkeleton } from "@/components/admin/MatrizPermisosSkeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoSkeleton />
      <MatrizPermisosSkeleton />
    </div>
  );
}
