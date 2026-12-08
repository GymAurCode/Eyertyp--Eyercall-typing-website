import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Megaphone } from "lucide-react";
import {
  releaseUpdatesApi,
  type ReleaseUpdate,
} from "../api/releaseUpdates";
import { ReleaseUpdateCard } from "../components/releases/ReleaseContent";
import { useReleaseUpdates } from "../components/releases/ReleaseUpdatesProvider";

const PAGE_SIZE = 10;

export default function ReleaseHistoryPage() {
  const [items, setItems] = useState<ReleaseUpdate[]>([]);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readOverrides, setReadOverrides] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const { guestReadIds, markRead, notificationError } = useReleaseUpdates();

  const loadPage = useCallback(async (nextPage: number, append: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const response = await releaseUpdatesApi.history(nextPage, PAGE_SIZE);
      setItems((current) =>
        append
          ? [
              ...current,
              ...response.items.filter(
                (release) => !current.some((item) => item.id === release.id),
              ),
            ]
          : response.items,
      );
      setTotal(response.total);
      setPage(nextPage);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load release history.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPage(1, false);
  }, [loadPage]);

  const handleMarkRead = async (releaseId: string) => {
    if (await markRead(releaseId)) {
      setReadOverrides((current) => new Set(current).add(releaseId));
    }
  };

  const hasMore = items.length < total;

  return (
    <main className="release-history-page">
      <header className="release-history-heading">
        <div className="release-history-mark" aria-hidden="true">
          <Megaphone size={22} />
        </div>
        <p className="release-history-eyebrow">EYERTYPE RELEASE NOTES</p>
        <h1>What's New</h1>
        <p>Product updates, fixes, and improvements—shared by the EyerType team.</p>
      </header>

      {(error || notificationError) && (
        <p className="release-history-error" role="alert">
          {error ?? notificationError}
        </p>
      )}

      {items.length > 0 ? (
        <div className="release-history-list">
          {items.map((release) => {
            const isRead =
              Boolean(release.is_read) ||
              guestReadIds.has(release.id) ||
              readOverrides.has(release.id);
            return (
              <ReleaseUpdateCard
                key={release.id}
                release={release}
                isRead={isRead}
                onMarkRead={
                  isRead ? undefined : () => void handleMarkRead(release.id)
                }
              />
            );
          })}
        </div>
      ) : !loading && !error ? (
        <div className="release-history-empty">
          <span>Release notes will appear here when the team publishes them.</span>
        </div>
      ) : null}

      {hasMore && (
        <button
          type="button"
          className="release-load-more"
          disabled={loading}
          onClick={() => void loadPage(page + 1, true)}
        >
          {loading && <LoaderCircle size={16} className="release-spinner" />}
          {loading ? "Loading updates…" : "Load older updates"}
        </button>
      )}
      {loading && items.length === 0 && (
        <p className="release-history-loading" role="status">
          <LoaderCircle size={17} className="release-spinner" />
          Loading release history…
        </p>
      )}
    </main>
  );
}
