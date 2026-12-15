import { PaginaCISkeleton, ResumenCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";

export default function Loading() {
  return (
    <PaginaCISkeleton>
      <ResumenCISkeleton />
    </PaginaCISkeleton>
  );
}
