import { EncabezadoSkeleton } from "@/components/admin/AdminSkeletons";
import { MaestrosSkeleton } from "@/components/admin/maestros/MaestrosSkeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoSkeleton />
      <MaestrosSkeleton />
    </div>
  );
}
