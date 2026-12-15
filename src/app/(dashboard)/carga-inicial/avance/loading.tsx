import { AvancePlanSkeleton } from "@/components/avance/AvanceSkeletons";
import { PaginaCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";

export default function Loading() {
  return (
    <PaginaCISkeleton>
      <AvancePlanSkeleton conArchivos />
    </PaginaCISkeleton>
  );
}
