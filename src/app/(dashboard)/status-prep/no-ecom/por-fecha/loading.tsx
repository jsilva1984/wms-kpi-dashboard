import {
  PaginaNoEcomSkeleton,
  PorFechaNoEcomSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <PorFechaNoEcomSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
