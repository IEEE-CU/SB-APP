import { AlertCircle } from "lucide-react";
import { Button, DataTable } from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import { showsLoadError } from "@/lib/queryErrors";
import { useSocietyOverview } from "@/queries/search";
import type { SocietyOverviewRow } from "@/services/search";

const rupees = (value: number) =>
  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** A column title, shortened where the screen is narrow. */
const short = (full: string, narrow: string) => (
  <>
    <span className="hidden sm:inline">{full}</span>
    <span className="sm:hidden">{narrow}</span>
  </>
);

const columns: Column[] = [
  {
    key: "shortName",
    header: "Society",
    render: (s: SocietyOverviewRow) => (
      <span className="font-medium text-ink" title={s.name}>
        {s.shortName}
      </span>
    ),
  },
  {
    key: "eventsHeld",
    header: short("Events held", "Held"),
    render: (s: SocietyOverviewRow) => (
      <span className="tabular-nums">{s.eventsHeld}</span>
    ),
  },
  {
    key: "reportsPending",
    header: short("Reports pending", "Pending"),
    render: (s: SocietyOverviewRow) => (
      <span className="tabular-nums">{s.reportsPending ?? "—"}</span>
    ),
  },
  {
    key: "spent",
    header: "Budget used",
    render: (s: SocietyOverviewRow) => {
      if (s.spent === null || s.budget === null) return "—";
      return (
        <span className="tabular-nums">
          {rupees(s.spent)}
          <span className="block text-caption text-ink-muted">
            {s.budget > 0
              ? `${Math.round((s.spent / s.budget) * 100)}% of ${rupees(s.budget)}`
              : "No budget set"}
          </span>
        </span>
      );
    },
  },
];

export default function SocietyOverview() {
  const query = useSocietyOverview();
  return (
    <section className="flex flex-col gap-2" aria-labelledby="overview-title">
      <h2 id="overview-title" className="text-section text-ink">
        Societies
      </h2>
      {showsLoadError(query) ? (
        <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={15} />
            <span>Failed to load society figures.</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={query.data ?? []}
          loading={query.isLoading}
        />
      )}
    </section>
  );
}
