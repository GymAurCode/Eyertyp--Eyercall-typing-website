import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { releaseUpdatesApi, type ReleaseUpdate } from "../../api/releaseUpdates";
import {
  getGuestReleaseReadIds,
  markGuestReleaseRead,
} from "../../lib/guestReleaseReadState";
import { useAuthStore } from "../../stores/authStore";
import { ReleaseUpdateCard } from "./ReleaseContent";

interface ReleaseUpdatesContextValue {
  unreadCount: number;
  guestReadIds: ReadonlySet<string>;
  notificationError: string | null;
  refresh: () => Promise<void>;
  markRead: (releaseId: string) => Promise<boolean>;
  hidePrompt: () => void;
}

const EMPTY_CONTEXT: ReleaseUpdatesContextValue = {
  unreadCount: 0,
  guestReadIds: new Set(),
  notificationError: null,
  refresh: async () => {},
  markRead: async () => false,
  hidePrompt: () => {},
};
const ReleaseUpdatesContext =
  createContext<ReleaseUpdatesContextValue>(EMPTY_CONTEXT);

function compareReleaseOrder(a: ReleaseUpdate, b: ReleaseUpdate): number {
  const aTime = Date.parse(a.published_at ?? "");
  const bTime = Date.parse(b.published_at ?? "");
  if (aTime !== bTime) return aTime - bTime;
  return a.id.localeCompare(b.id);
}

export function useReleaseUpdates(): ReleaseUpdatesContextValue {
  return useContext(ReleaseUpdatesContext);
}

export function ReleaseUpdatesProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [guestReadIds, setGuestReadIds] = useState(
    () => new Set(getGuestReleaseReadIds()),
  );
  const [prompt, setPrompt] = useState<ReleaseUpdate | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const dismissedThroughRef = useRef<ReleaseUpdate | null>(null);
  const lastUserIdRef = useRef(userId);
  const promptRef = useRef<ReleaseUpdate | null>(null);

  useEffect(() => {
    promptRef.current = prompt;
  }, [prompt]);

  const refresh = useCallback(async () => {
    try {
      const state = await releaseUpdatesApi.notificationState(
        userId ? [] : getGuestReleaseReadIds(),
      );
      setUnreadCount(state.unread_count);
      if (state.latest_unread) {
        const dismissedThrough = dismissedThroughRef.current;
        if (
          !dismissedThrough ||
          compareReleaseOrder(state.latest_unread, dismissedThrough) > 0
        ) {
          setPrompt(state.latest_unread);
        }
      } else {
        setPrompt(null);
      }
      setNotificationError(null);
    } catch (error) {
      setNotificationError(
        error instanceof Error
          ? error.message
          : "Could not check for release updates.",
      );
    }
  }, [userId]);

  useEffect(() => {
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      dismissedThroughRef.current = null;
      setPrompt(null);
      setGuestReadIds(new Set(getGuestReleaseReadIds()));
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 45_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refresh, userId]);

  const hidePrompt = useCallback(() => {
    if (promptRef.current) dismissedThroughRef.current = promptRef.current;
    setPrompt(null);
  }, []);

  const markRead = useCallback(
    async (releaseId: string) => {
      try {
        if (userId) {
          await releaseUpdatesApi.markRead(releaseId);
        } else {
          setGuestReadIds(new Set(markGuestReleaseRead(releaseId)));
        }
        const currentPrompt = promptRef.current;
        if (currentPrompt?.id === releaseId) {
          dismissedThroughRef.current = currentPrompt;
          setPrompt(null);
        }
        setNotificationError(null);
        await refresh();
        return true;
      } catch (error) {
        setNotificationError(
          error instanceof Error ? error.message : "Could not mark this update as read.",
        );
        return false;
      }
    },
    [refresh, userId],
  );

  useEffect(() => {
    if (!prompt) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") void markRead(prompt.id);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [markRead, prompt]);

  const value: ReleaseUpdatesContextValue = {
    unreadCount,
    guestReadIds,
    notificationError,
    refresh,
    markRead,
    hidePrompt,
  };

  return (
    <ReleaseUpdatesContext.Provider value={value}>
      {children}
      {notificationError && (
        <div className="release-notification-error" role="status">
          <span>{notificationError}</span>
          <button
            type="button"
            aria-label="Dismiss notification error"
            onClick={() => setNotificationError(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {prompt && (
        <div
          className="release-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) void markRead(prompt.id);
          }}
        >
          <section
            className="release-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="release-modal-title"
          >
            <button
              type="button"
              className="release-modal-close"
              aria-label="Dismiss update and mark it as read"
              onClick={() => void markRead(prompt.id)}
            >
              <X size={18} />
            </button>
            <p className="release-modal-eyebrow">WHAT'S NEW · v{prompt.version}</p>
            {(prompt.release_date ?? prompt.published_at) && (
              <time
                className="release-modal-date"
                dateTime={prompt.release_date ?? prompt.published_at ?? undefined}
              >
                {new Date(prompt.release_date ?? prompt.published_at!).toLocaleDateString(
                  undefined,
                  { year: "numeric", month: "long", day: "numeric" },
                )}
              </time>
            )}
            <h1 id="release-modal-title">{prompt.title}</h1>
            <div className="release-modal-content">
              <ReleaseUpdateCard release={prompt} isRead />
            </div>
            <div className="release-modal-actions">
              <button
                type="button"
                className="release-history-button"
                onClick={async () => {
                  const marked = await markRead(prompt.id);
                  if (!marked) hidePrompt();
                  navigate("/whats-new");
                }}
              >
                View release history
              </button>
              <button
                type="button"
                className="release-read-button"
                onClick={() => void markRead(prompt.id)}
              >
                Got it
              </button>
            </div>
          </section>
        </div>
      )}
    </ReleaseUpdatesContext.Provider>
  );
}
