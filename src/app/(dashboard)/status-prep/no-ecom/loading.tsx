import {
  PaginaNoEcomSkeleton,
  ResumenNoEcomSkeleton,
} from "@/components/noecom/NoEcomSkeletons";

export default function Loading() {
  return (
    <PaginaNoEcomSkeleton>
      <ResumenNoEcomSkeleton />
    </PaginaNoEcomSkeleton>
  );
}
