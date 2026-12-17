import { PaginaEcomSkeleton, PendientesEcomSkeleton } from "@/components/ecom/EcomSkeletons";

export default function Loading() {
  return (
    <PaginaEcomSkeleton>
      <PendientesEcomSkeleton />
    </PaginaEcomSkeleton>
  );
}
