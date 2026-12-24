import { useState } from "react";
import {
  Badge,
  DataTable,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import { Select } from "@/components/ui/Input";
import { extractServerError } from "@/lib/format";
import { useAuditLogs } from "@/queries/admin";
import type { AuditEntry } from "@/services/admin";

const MODULES = [
  "roles_access",
  "finance",
  "members",
  "events",
  "projects",
  "reports",
  "announcements",
  "community_hub",
  "settings",
  "dashboard",
];

const words = (value: string) => value.replace(/_/g, " ");

/** Who did what, newest first. */
export default function AuditLogPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({
    module: "",
    result: "",
    dateFrom: "",
    dateTo: "",
  });
  // the days picked are days where the reader is, as the timestamps shown are
  const instant = (day: string, time: string) =>
    day && new Date(`${day}T${time}`).toISOString();
  const query = useAuditLogs({
    page,
    limit: 25,
    ...Object.fromEntries(
      Object.entries({
        ...filters,
        dateFrom: instant(filters.dateFrom, "00:00:00.000"),
        dateTo: instant(filters.dateTo, "23:59:59.999"),
      }).filter(([, v]) => v),
    ),
  });
  const set =
    (key: keyof typeof filters) => (e: { target: { value: string } }) => {
      setFilters((f) => ({ ...f, [key]: e.target.value }));
      setPage(1);
    };

  const columns: Column[] = [
    {
      key: "action",
      header: "What happened",
      render: (r: AuditEntry) => (
        <div className="min-w-0 max-w-xl">
          <span className="block text-body-sm text-ink capitalize">
            {words(r.action)}
          </span>
          <span className="block text-caption text-ink-muted break-words">
            {r.reason}
          </span>
        </div>
      ),
    },
    {
      key: "user",
      header: "Who",
      render: (r: AuditEntry) => (
        <span className="text-body-sm text-ink-secondary">
          {r.user?.name ?? "—"}
        </span>
      ),
    },
    {
      key: "result",
      header: "Result",
      render: (r: AuditEntry) =>
        r.result ? (
          <Badge variant={r.result === "denied" ? "danger" : "success"}>
            {r.result}
          </Badge>
        ) : null,
    },
    {
      key: "timestamp",
      header: "When",
      render: (r: AuditEntry) => (
        <span className="text-caption text-ink-muted tabular-nums whitespace-nowrap">
          {new Date(r.timestamp).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Audit log" />
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        <Select
          id="audit-module"
          label="Area"
          value={filters.module}
          onChange={set("module")}
        >
          <option value="">All areas</option>
          {MODULES.map((m) => (
            <option key={m} value={m}>
              {words(m)}
            </option>
          ))}
        </Select>
        <Select
          id="audit-result"
          label="Result"
          value={filters.result}
          onChange={set("result")}
        >
          <option value="">All results</option>
          <option value="allowed">Allowed</option>
          <option value="denied">Denied</option>
        </Select>
        <Input
          id="audit-from"
          type="date"
          label="From"
          value={filters.dateFrom}
          onChange={set("dateFrom")}
        />
        <Input
          id="audit-to"
          type="date"
          label="To"
          value={filters.dateTo}
          onChange={set("dateTo")}
        />
      </div>

      {query.isError ? (
        <EmptyState
          title="Could not load the audit log"
          description={extractServerError(query.error, "Please try again.")}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={query.data?.data ?? []}
            loading={query.isLoading}
            stale={query.isPlaceholderData}
            emptyState={<EmptyState title="Nothing recorded for this filter" />}
          />
          {query.data?.meta && (
            <Pagination meta={query.data.meta} onPageChange={setPage} />
          )}
        </>
      )}
    </div>
  );
}
