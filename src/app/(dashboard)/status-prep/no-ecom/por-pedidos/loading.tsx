import {
  PaginaNoEcomSkeleton,
  PorPedidosNoEcomSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <PorPedidosNoEcomSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
