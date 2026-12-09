import { PaginaEcomSkeleton, ResumenEcomSkeleton } from "@/components/ecom/EcomSkeletons";

export default function Loading() {
  return (
    <PaginaEcomSkeleton>
      <ResumenEcomSkeleton />
    </PaginaEcomSkeleton>
  );
}
