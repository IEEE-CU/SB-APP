import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { getFinancialInsights } from "@/services/geminiService";
import { Button, LoadingSpinner, Select } from "@/components/ui";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";

export default function AiAuditPage() {
  const { hasAccess, isSuperAdmin } = usePermissions();
  const canViewFinance = isSuperAdmin || hasAccess("finance", "view");
  const { societies, activeSocietyId, seesAll, defaultSocietyId } =
    useHeldSocieties();

  const [selectedSociety, setSelectedSociety] = useState<string>(
    activeSocietyId || defaultSocietyId,
  );
  const [insights, setInsights] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [loadStatus, setLoadStatus] = useState<"ready" | "forbidden" | "error">(
    "ready",
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedSociety && defaultSocietyId) {
      setSelectedSociety(defaultSocietyId);
    }
  }, [defaultSocietyId, selectedSociety]);

  const fetchAuditData = useCallback(
    async (societyId?: string) => {
      if (!canViewFinance) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      setLoadStatus("ready");
      try {
        const result = await getFinancialInsights(societyId || undefined);
        setInsights(result);
      } catch (err) {
        const classified = classifyLoadError(
          err,
          "Failed to execute AI financial audit.",
        );
        setLoadStatus(
          classified.status === "forbidden" ? "forbidden" : "error",
        );
        setError(classified.message);
      } finally {
        setLoading(false);
      }
    },
    [canViewFinance],
  );

  useEffect(() => {
    void fetchAuditData(selectedSociety || undefined);
  }, [fetchAuditData, selectedSociety]);

  const selectedLabel =
    societies.find((s) => s.id === selectedSociety)?.name ||
    (seesAll ? "All units (Student Branch)" : "Selected unit");

  return (
    <DetailPageLayout
      backTo="/reports"
      backLabel="Back to reports"
      title="AI Financial Auditor"
      subtitle="Automated financial audit via Google Gemini"
      forbidden={!canViewFinance || loadStatus === "forbidden"}
      forbiddenMessage="You need finance view permission to run the AI financial audit."
      error={loadStatus === "error" ? error : null}
      onRetry={() => fetchAuditData(selectedSociety || undefined)}
      actions={
        <Button
          variant="secondary"
          size="sm"
          loading={loading}
          onClick={() => fetchAuditData(selectedSociety || undefined)}
        >
          <RefreshCw size={14} />
          <span>Re-audit</span>
        </Button>
      }
      sidePanel={
        <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
          <h2 className="text-section text-ink">Scope</h2>
          <Select
            id="ai-audit-society"
            label="Unit"
            value={selectedSociety}
            disabled={!seesAll && societies.length <= 1}
            onChange={(e) => setSelectedSociety(e.target.value)}
          >
            {seesAll && <option value="">All units (Student Branch)</option>}
            {!seesAll && societies.length === 0 && (
              <option value="">No unit available</option>
            )}
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.shortName || s.name.substring(0, 4)})
              </option>
            ))}
          </Select>
          <p className="text-caption text-ink-muted">
            Auditing <strong className="text-ink">{selectedLabel}</strong>
          </p>
        </section>
      }
    >
      <section className="border border-hairline rounded-md bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-hairline">
          <Sparkles size={16} className="text-primary" />
          <h2 className="text-section text-ink">Audit summary</h2>
        </div>

        {loading ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2">
            <LoadingSpinner />
            <p className="text-caption text-ink-muted">
              Analyzing IEEE financial data...
            </p>
          </div>
        ) : (
          <div className="text-body-sm text-ink-secondary leading-relaxed whitespace-pre-line">
            {insights || "No audit insights returned."}
          </div>
        )}
      </section>
    </DetailPageLayout>
  );
}
