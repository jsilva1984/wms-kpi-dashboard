import { PaginaEcomSkeleton, PorFechaEcomSkeleton } from "@/components/ecom/EcomSkeletons";

export default function Loading() {
  return (
    <PaginaEcomSkeleton>
      <PorFechaEcomSkeleton />
    </PaginaEcomSkeleton>
  );
}
