import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import { testApi } from "../api/endpoints";
import type { HistoryItem } from "../lib/types";
import { useAuthStore } from "../stores/authStore";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  PageHeader,
  PageShell,
  RequireAuth,
  Segmented,
  Skeleton,
} from "../components/ui";

const MODES = [
  { value: "all", label: "All" },
  { value: "time", label: "Time" },
  { value: "words", label: "Words" },
  { value: "quote", label: "Quote" },
];

const PAGE_SIZE = 20;

const STATUS_TONE = {
  valid: "success",
  suspicious: "warning",
  rejected: "danger",
} as const;

function describeMode(item: HistoryItem): string {
  if (item.mode === "time") return `Time ${item.duration_seconds}s`;
  if (item.mode === "words") return `${item.word_count} words`;
  return "Quote";
}

export default function HistoryPage() {
  const user = useAuthStore((s) => s.user);
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState("all");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await testApi.history({
        page,
        page_size: PAGE_SIZE,
        mode: mode === "all" ? undefined : mode,
      });
      setItems(res.items);
      setPages(res.pages);
      setTotal(res.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [user, page, mode]);

  useEffect(() => {
    void fetchPage();
  }, [fetchPage]);

  return (
    <RequireAuth isAuthenticated={Boolean(user)} what="your test history">
      <PageShell>
        <PageHeader
          icon={<History size={22} />}
          title="History"
          subtitle={
            total > 0
              ? `${total} result${total === 1 ? "" : "s"} recorded`
              : "Every test you have saved"
          }
          actions={
            <Segmented
              ariaLabel="Filter by mode"
              value={mode}
              onChange={(v) => {
                setMode(v);
                setPage(1);
              }}
              options={MODES}
            />
          }
        />

        {error && <ErrorNotice message={error} onRetry={() => void fetchPage()} />}

        {loading ? (
          <Card>
            <div
              className="flex flex-col gap-2"
              role="status"
              aria-live="polite"
              aria-label="Loading history"
            >
              <span className="sr-only">Loading…</span>
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} height={28} />
              ))}
            </div>
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<History size={20} aria-hidden="true" />}
              title={
                mode === "all"
                  ? "No tests recorded yet"
                  : `No ${mode} tests recorded`
              }
              body="Run a test and it will appear here."
            />
          </Card>
        ) : (
          <Card padding="none">
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Mode</th>
                    <th scope="col" className="table-num">
                      WPM
                    </th>
                    <th scope="col" className="table-num">
                      Raw
                    </th>
                    <th scope="col" className="table-num">
                      Acc
                    </th>
                    <th scope="col" className="table-num">
                      Errors
                    </th>
                    <th scope="col" className="table-num">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap text-[var(--text-muted)]">
                        {new Date(item.created_at).toLocaleString(undefined, {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="whitespace-nowrap font-medium">
                        {describeMode(item)}
                      </td>
                      <td className="table-num font-semibold">
                        {Math.round(item.adjusted_wpm)}
                      </td>
                      <td className="table-num text-[var(--text-muted)]">
                        {Math.round(item.raw_wpm)}
                      </td>
                      <td className="table-num text-[var(--text-muted)]">
                        {item.accuracy.toFixed(1)}%
                      </td>
                      <td className="table-num text-[var(--text-muted)]">
                        {item.errors}
                      </td>
                      <td className="table-num">
                        <Badge tone={STATUS_TONE[item.result_status]}>
                          {item.result_status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {pages > 1 && (
          <nav
            className="mt-6 flex items-center justify-center gap-3"
            aria-label="Pagination"
          >
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Previous
            </Button>
            <span className="text-sm tabular text-[var(--text-muted)]">
              Page {page} of {pages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= pages || loading}
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
            >
              Next
              <ChevronRight size={14} aria-hidden="true" />
            </Button>
          </nav>
        )}
      </PageShell>
    </RequireAuth>
  );
}
