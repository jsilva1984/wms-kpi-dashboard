import { PaginaRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";
import { SeguimientoSkeleton } from "@/components/seguimiento/SeguimientoSkeletons";

export default function Loading() {
  return (
    <PaginaRemSkeleton>
      <SeguimientoSkeleton />
    </PaginaRemSkeleton>
  );
}
