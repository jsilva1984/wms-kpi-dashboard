import { ControlSkeleton } from "@/components/expedicion/control/ControlSkeleton";

export default function Loading() {
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h1 className="text-lg font-bold tracking-tight text-foreground">Control de bultos</h1>
      </div>
      <ControlSkeleton />
    </>
  );
}
