import type { Metadata } from "next";
import { ExecutiveOverview } from "@/components/dashboard/ExecutiveOverview";

export const metadata: Metadata = {
  title: "Resumen Ejecutivo | WMS Pulse",
};

export default function OverviewPage() {
  return <ExecutiveOverview />;
}
