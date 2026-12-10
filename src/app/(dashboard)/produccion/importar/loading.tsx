import {
  ImportarProduccionSkeleton,
  PaginaProduccionSkeleton,
} from "@/components/produccion/ProduccionSkeletons";

export default function Loading() {
  return (
    <PaginaProduccionSkeleton>
      <ImportarProduccionSkeleton />
    </PaginaProduccionSkeleton>
  );
}
