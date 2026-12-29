import { HistoricoEscaneosSkeleton } from "@/components/expedicion/HistoricoEscaneosSkeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-64 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <HistoricoEscaneosSkeleton />
    </div>
  );
}
