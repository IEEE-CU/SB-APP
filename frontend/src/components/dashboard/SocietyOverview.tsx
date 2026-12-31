import toast from "react-hot-toast";
import { extractServerError } from "@/lib/format";
import { type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { Button, DataTable, Select } from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import { useListTable } from "@/hooks/useListTable";
import { showsLoadError } from "@/lib/queryErrors";
import { parseTerm, termLabel } from "@/lib/term";
import { showUnit } from "@/lib/showUnit";
import { switchToUnit } from "@/pages/tasks/taskUi";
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

/** What is waiting on someone, most first; then by name, the order the rows come in. */
const attention = (s: SocietyOverviewRow) =>
  (s.reportsPending ?? 0) + (s.overdueTasks ?? 0);

function sortValue(s: SocietyOverviewRow, key: string): string | number {
  if (key === "shortName") return s.shortName;
  if (key === "attention") return attention(s);
  // what the reader may not see sorts below nothing
  return s[key as "eventsHeld"] ?? -1;
}
const matches = () => true;

function Figure({
  label,
  onOpen,
  children,
}: {
  label: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onOpen}
      className="text-left tabular-nums text-primary hover:underline"
    >
      {children}
    </button>
  );
}

// budget is null for all time, which no one budget covers
const used = (spent: number, budget: number | null) => (
  <>
    {rupees(spent)}
    {budget !== null && (
      <span className="block text-caption font-normal text-ink-muted">
        {budget > 0 ? (
          <>
            {Math.round((spent / budget) * 100)}%
            <span className="hidden sm:inline"> of {rupees(budget)}</span>
          </>
        ) : (
          short("No budget set", "Not set")
        )}
      </span>
    )}
  </>
);

export default function SocietyOverview() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const chosen =
    params.get("term") === "all"
      ? "all"
      : String(parseTerm(params.get("term")) ?? "current");
  const query = useSocietyOverview(chosen);
  const rows = query.data?.data ?? [];
  const term = query.data?.meta.term ?? null;
  const terms = query.data?.meta.terms ?? [];
  const table = useListTable(rows, {
    initialKey: "attention",
    initialDirection: "desc",
    sortValue,
    matches,
  });

  const inTermQuery = term === null ? "" : `&term=${term}`;
  const count = (
    s: SocietyOverviewRow,
    value: number | null,
    what: string,
    path: string,
  ) => {
    if (value === null) return "—";
    if (value === 0) return <span className="tabular-nums">0</span>;
    return (
      <Figure
        label={`${s.shortName}: ${value} ${what}`}
        onOpen={async () => {
          // someone in several units reads a list under the one it is about
          await switchToUnit(s.id);
          navigate(path);
        }}
      >
        {value}
      </Figure>
    );
  };

  const columns: Column[] = [
    {
      key: "shortName",
      header: "Society",
      sortable: true,
      render: (s: SocietyOverviewRow) => (
        <span className="font-medium text-ink" title={s.name}>
          {s.shortName}
        </span>
      ),
    },
    {
      key: "eventsHeld",
      header: short("Events held", "Held"),
      sortable: true,
      render: (s: SocietyOverviewRow) =>
        count(
          s,
          s.eventsHeld,
          "events held",
          `/events?held=1&unit=${s.id}${inTermQuery}`,
        ),
    },
    {
      key: "reportsPending",
      header: short("Reports pending", "Pending"),
      sortable: true,
      render: (s: SocietyOverviewRow) =>
        count(
          s,
          s.reportsPending,
          "reports pending",
          `/reports?status=SUBMITTED&unit=${s.id}`,
        ),
    },
    {
      key: "overdueTasks",
      header: short("Overdue tasks", "Overdue"),
      sortable: true,
      render: (s: SocietyOverviewRow) =>
        count(
          s,
          s.overdueTasks,
          "overdue tasks",
          `/tasks?unit=${s.id}&overdue=1`,
        ),
    },
    {
      key: "spent",
      header: short("Budget used", "Used"),
      sortable: true,
      render: (s: SocietyOverviewRow) => {
        if (s.spent === null) return "—";
        return (
          <Figure
            // the label replaces what is inside, so it says the figures too
            label={[
              `${s.shortName}: budget used ${rupees(s.spent)}`,
              s.budget === null
                ? ""
                : s.budget > 0
                  ? ` of ${rupees(s.budget)}`
                  : ", no budget set",
            ].join("")}
            onOpen={async () => {
              // the finance page shows the unit picked in the sidebar
              try {
                await showUnit(s.id);
              } catch (err) {
                return void toast.error(
                  extractServerError(err, "Could not switch unit"),
                );
              }
              navigate(`/finance?unit=${s.id}${inTermQuery}`);
            }}
          >
            {used(s.spent, s.budget)}
          </Figure>
        );
      },
    },
  ];

  // a sum of the figures the reader may see; none of them, none shown
  const sum = (
    key: "eventsHeld" | "reportsPending" | "overdueTasks" | "budget" | "spent",
  ) => {
    const known = rows.map((r) => r[key]).filter((v) => v !== null);
    return known.length
      ? Math.round(known.reduce((a, b) => a + b, 0) * 100) / 100
      : null;
  };
  const spent = sum("spent");
  const totals =
    rows.length > 1
      ? {
          shortName: "Total",
          eventsHeld: <span className="tabular-nums">{sum("eventsHeld")}</span>,
          reportsPending: (
            <span className="tabular-nums">{sum("reportsPending") ?? "—"}</span>
          ),
          overdueTasks: (
            <span className="tabular-nums">{sum("overdueTasks") ?? "—"}</span>
          ),
          spent: (
            <span className="tabular-nums">
              {spent === null ? "—" : used(spent, sum("budget"))}
            </span>
          ),
        }
      : undefined;

  return (
    <section className="flex flex-col gap-2" aria-labelledby="overview-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="overview-title" className="text-section text-ink">
          Societies
        </h2>
        <Select
          aria-label="Term"
          value={chosen === "current" ? String(term ?? "") : chosen}
          onChange={(e) =>
            setParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set("term", e.target.value);
                return next;
              },
              { replace: true },
            )
          }
          className="w-36 h-8 text-body-sm"
        >
          {terms.map((year) => (
            <option key={year} value={year}>
              {termLabel(year)}
            </option>
          ))}
          <option value="all">All time</option>
        </Select>
      </div>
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
        <>
          <DataTable
            columns={columns}
            data={table.data}
            loading={query.isLoading}
            sortKey={table.sortKey}
            sortDirection={table.sortDirection}
            onSort={table.handleSort}
            footer={totals}
            compact
          />
          <p className="text-caption text-ink-muted">
            Events and money are for the term chosen. Pending reports and
            overdue tasks are as of today.
          </p>
        </>
      )}
    </section>
  );
}
