import { Suspense } from "react";
import { HistoricalComparisonDashboard } from "@/components/dashboard/historical-comparison-dashboard";
import { Loader2 } from "lucide-react";

export default function HistoricalComparisonPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center gap-2 text-sm text-muted-foreground p-8">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading Historical Comparison...
        </div>
      }
    >
      <HistoricalComparisonDashboard />
    </Suspense>
  );
}
