import { AvancePlanSkeleton } from "@/components/avance/AvanceSkeletons";
import { PaginaRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";

export default function Loading() {
  return (
    <PaginaRemSkeleton>
      <AvancePlanSkeleton />
    </PaginaRemSkeleton>
  );
}
