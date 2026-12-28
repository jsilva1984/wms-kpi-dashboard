import { PaginaNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { StatusOleadasSkeleton } from "@/components/planificar/status-oleadas/StatusOleadasSkeleton";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <StatusOleadasSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
