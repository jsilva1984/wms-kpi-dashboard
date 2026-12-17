import { PaginaNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { PlanificarSkeleton } from "@/components/planificar/PlanificarSkeleton";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <PlanificarSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
