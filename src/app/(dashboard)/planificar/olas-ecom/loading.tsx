import { PaginaNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { OlasEcomSkeleton } from "@/components/planificar/olas-ecom/OlasEcomSkeleton";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <OlasEcomSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
