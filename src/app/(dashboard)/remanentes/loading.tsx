import { PaginaRemSkeleton, ResumenRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";

export default function Loading() {
  return (
    <PaginaRemSkeleton>
      <ResumenRemSkeleton />
    </PaginaRemSkeleton>
  );
}
