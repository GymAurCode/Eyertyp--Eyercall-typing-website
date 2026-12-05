import { CloudOff, Save } from "lucide-react";
import { Link } from "react-router-dom";
import { useState } from "react";
import { testApi } from "../../api/endpoints";
import { getAccessToken } from "../../api/client";
import { Button } from "../ui";
import {
  clearPending,
  readPending,
  writePending,
  type PendingResult,
} from "./pendingResult";

export interface TestNoticesProps {
  /** True when the test text came from the local generator, not the API. */
  offline: boolean;
}

/**
 * Non-blocking notices above the typing area: an offline indicator and a
 * banner offering to retry an unsaved result.
 */
export default function TestNotices({ offline }: TestNoticesProps) {
  const [pending, setPending] = useState<PendingResult | null>(() =>
    readPending(),
  );
  const [busy, setBusy] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  if (!offline && !pending) return null;

  const retrySave = async () => {
    if (!pending) return;
    setBusy(true);
    setRetryError(null);
    try {
      await testApi.complete(pending.sessionId, pending.events);
      clearPending();
      setPending(null);
    } catch (e) {
      setRetryError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    clearPending();
    setPending(null);
    setRetryError(null);
  };

  return (
    <div className="mb-4 flex flex-col gap-3">
      {offline && (
        <div className="notice" role="status">
          <CloudOff size={15} aria-hidden="true" />
          <span>
            Running offline — the test text was generated locally, so{" "}
            <strong>this result won&apos;t be saved</strong>.{" "}
            {!getAccessToken() && (
              <>
                <Link to="/login">Log in</Link> to save your results.
              </>
            )}
          </span>
        </div>
      )}

      {pending && (
        <div className="notice notice-warning" role="status">
          <Save size={15} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            You have an unsaved test result
            {retryError ? ` — ${retryError}` : "."}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {getAccessToken() ? (
              <Button
                size="sm"
                variant="primary"
                loading={busy}
                onClick={retrySave}
              >
                Save now
              </Button>
            ) : (
              <Link to="/login" className="btn btn-sm btn-primary">
                Log in
              </Link>
            )}
            <Button size="sm" variant="ghost" onClick={discard}>
              Discard
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export { clearPending, readPending, writePending };
export type { PendingResult };
