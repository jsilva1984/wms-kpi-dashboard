import {
  PaginaProduccionSkeleton,
  ResumenProduccionSkeleton,
} from "@/components/produccion/ProduccionSkeletons";

export default function Loading() {
  return (
    <PaginaProduccionSkeleton>
      <ResumenProduccionSkeleton />
    </PaginaProduccionSkeleton>
  );
}
