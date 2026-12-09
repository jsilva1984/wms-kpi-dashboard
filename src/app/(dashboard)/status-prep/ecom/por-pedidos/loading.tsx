import { PaginaEcomSkeleton, PorPedidosEcomSkeleton } from "@/components/ecom/EcomSkeletons";

export default function Loading() {
  return (
    <PaginaEcomSkeleton>
      <PorPedidosEcomSkeleton />
    </PaginaEcomSkeleton>
  );
}
