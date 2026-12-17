import {
  PaginaNoEcomSkeleton,
  PendientesNoEcomSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <PendientesNoEcomSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
