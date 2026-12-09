import {
  PaginaNoEcomSkeleton,
  PorClientesNoEcomSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <PorClientesNoEcomSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
