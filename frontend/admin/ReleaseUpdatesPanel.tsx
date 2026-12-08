import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  FilePlus2,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  RELEASE_CATEGORIES,
  type ReleaseCategory,
  type ReleaseUpdate,
} from "../src/api/releaseUpdates";
import { ReleaseUpdateCard } from "../src/components/releases/ReleaseContent";

type AdminRelease = ReleaseUpdate & { created_by: string };
type ReleasePage = {
  items: AdminRelease[];
  total: number;
  page: number;
  page_size: number;
};
type EntryDraft = { category: ReleaseCategory; description: string };
type ReleaseDraft = {
  title: string;
  version: string;
  release_date: string;
  is_featured: boolean;
  entries: EntryDraft[];
};
type StatusFilter = "all" | "draft" | "published";

const PAGE_SIZE = 20;
const EMPTY_DRAFT: ReleaseDraft = {
  title: "",
  version: "",
  release_date: "",
  is_featured: false,
  entries: [{ category: "General Update", description: "" }],
};

async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") message = body.detail;
      else if (Array.isArray(body.detail)) {
        message = body.detail
          .map((item: { msg?: string }) => item.msg ?? "")
          .filter(Boolean)
          .join("; ");
      }
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function dateLabel(value: string | null): string {
  if (!value) return "Publication date on publish";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "—"
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}

function toDraft(release: AdminRelease): ReleaseDraft {
  return {
    title: release.title,
    version: release.version,
    release_date: release.release_date?.slice(0, 10) ?? "",
    is_featured: release.is_featured,
    entries: release.entries.map(({ category, description }) => ({
      category,
      description,
    })),
  };
}

function makePreview(draft: ReleaseDraft): ReleaseUpdate {
  const now = new Date().toISOString();
  return {
    id: "preview",
    title: draft.title || "Release title preview",
    version: draft.version || "1.0.0",
    status: "draft",
    is_featured: draft.is_featured,
    release_date: draft.release_date
      ? new Date(`${draft.release_date}T00:00:00.000Z`).toISOString()
      : null,
    published_at: null,
    created_at: now,
    updated_at: now,
    entries: draft.entries.map((entry, display_order) => ({
      ...entry,
      display_order,
    })),
  };
}

function EntryEditor({
  entry,
  index,
  total,
  onChange,
  onRemove,
  onMove,
}: {
  entry: EntryDraft;
  index: number;
  total: number;
  onChange: (entry: EntryDraft) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const insertFormatting = (before: string, after = "") => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = textarea.value.slice(start, end);
    const insertion = `${before}${selected || "text"}${after}`;
    textarea.setRangeText(insertion, start, end, "select");
    onChange({ ...entry, description: textarea.value });
    textarea.focus();
  };

  const insertBullets = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = textarea.value.slice(start, end);
    const lines = (selected || "List item")
      .split(/\r?\n/)
      .map((line) => (line.startsWith("- ") ? line : `- ${line}`))
      .join("\n");
    textarea.setRangeText(lines, start, end, "select");
    onChange({ ...entry, description: textarea.value });
    textarea.focus();
  };

  return (
    <section className="release-entry-editor">
      <header className="release-entry-editor-head">
        <label>
          <span>Category</span>
          <select
            value={entry.category}
            onChange={(event) =>
              onChange({ ...entry, category: event.target.value as ReleaseCategory })
            }
          >
            {RELEASE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <div className="release-entry-order">
          <button
            type="button"
            className="release-small-action"
            aria-label={`Move entry ${index + 1} up`}
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            className="release-small-action"
            aria-label={`Move entry ${index + 1} down`}
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown size={14} />
          </button>
          <button
            type="button"
            className="release-small-action danger"
            aria-label={`Remove entry ${index + 1}`}
            disabled={total === 1}
            onClick={onRemove}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </header>
      <div className="release-format-toolbar" aria-label="Description formatting">
        <button type="button" onClick={() => insertFormatting("**", "**")}>
          Bold
        </button>
        <button type="button" onClick={() => insertFormatting("*", "*")}>
          Italic
        </button>
        <button type="button" onClick={insertBullets}>
          Bullet list
        </button>
        <span>Markdown formatting is supported</span>
      </div>
      <textarea
        ref={textareaRef}
        rows={4}
        maxLength={6000}
        value={entry.description}
        onChange={(event) =>
          onChange({ ...entry, description: event.target.value })
        }
        placeholder="Describe this change. Use - for bullet points."
        required
      />
    </section>
  );
}

export default function ReleaseUpdatesPanel({
  setError,
}: {
  setError: (message: string) => void;
}) {
  const [items, setItems] = useState<AdminRelease[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AdminRelease | null>(null);
  const [draft, setDraft] = useState<ReleaseDraft>(EMPTY_DRAFT);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [localError, setLocalError] = useState("");

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setLocalError("");
    const params = new URLSearchParams({
      status: filter,
      q: submittedQuery,
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    try {
      const response = await adminRequest<ReleasePage>(
        `/api/admin/releases?${params.toString()}`,
      );
      setItems(response.items);
      setTotal(response.total);
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not load release updates.";
      setLocalError(message);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [filter, page, setError, submittedQuery]);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  const startCreate = () => {
    setEditing(null);
    setDraft({ ...EMPTY_DRAFT, entries: [{ ...EMPTY_DRAFT.entries[0] }] });
    setEditorOpen(true);
    setLocalError("");
  };

  const startEdit = (release: AdminRelease) => {
    setEditing(release);
    setDraft(toDraft(release));
    setEditorOpen(true);
    setLocalError("");
  };

  const saveDraft = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWorking(true);
    setLocalError("");
    const body = {
      title: draft.title,
      version: draft.version,
      is_featured: draft.is_featured,
      release_date: draft.release_date || null,
      entries: draft.entries,
    };
    try {
      await adminRequest(
        editing
          ? `/api/admin/releases/${encodeURIComponent(editing.id)}`
          : "/api/admin/releases",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(body),
        },
      );
      setEditorOpen(false);
      setEditing(null);
      await loadReleases();
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not save this update.";
      setLocalError(message);
      setError(message);
    } finally {
      setWorking(false);
    }
  };

  const changeEntry = (index: number, entry: EntryDraft) => {
    setDraft((current) => ({
      ...current,
      entries: current.entries.map((item, itemIndex) =>
        itemIndex === index ? entry : item,
      ),
    }));
  };

  const moveEntry = (index: number, direction: -1 | 1) => {
    setDraft((current) => {
      const entries = [...current.entries];
      const target = index + direction;
      if (target < 0 || target >= entries.length) return current;
      [entries[index], entries[target]] = [entries[target], entries[index]];
      return { ...current, entries };
    });
  };

  const runReleaseAction = async (
    release: AdminRelease,
    action: "publish" | "unpublish" | "delete",
  ) => {
    if (
      action === "delete" &&
      !window.confirm(
        `Permanently delete "${release.title}"? This also removes user read records.`,
      )
    ) {
      return;
    }
    if (
      action === "unpublish" &&
      !window.confirm(`Unpublish "${release.title}" and hide it from users?`)
    ) {
      return;
    }

    setWorking(true);
    setLocalError("");
    try {
      const path = `/api/admin/releases/${encodeURIComponent(release.id)}`;
      if (action === "delete") {
        await adminRequest(path, { method: "DELETE" });
      } else {
        await adminRequest(`${path}/${action}`, { method: "POST" });
      }
      await loadReleases();
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : `Could not ${action} this update.`;
      setLocalError(message);
      setError(message);
    } finally {
      setWorking(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const preview = makePreview(draft);

  return (
    <section className="release-admin">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MANUAL RELEASE NOTES</p>
          <h1>What's New</h1>
          <p className="muted">
            Write and publish product updates for the EyerType community.
          </p>
        </div>
        <button className="primary-button release-create-button" onClick={startCreate}>
          <FilePlus2 size={16} />
          Create update
        </button>
      </div>

      {localError && (
        <p className="error-banner" role="alert">
          {localError}
          <button type="button" onClick={() => setLocalError("")}>Dismiss</button>
        </p>
      )}

      <section className="panel-card glass release-admin-list">
        <div className="release-admin-toolbar">
          <form
            className="release-search"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setSubmittedQuery(query.trim());
            }}
          >
            <Search size={16} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search title, version, or description"
              aria-label="Search release updates"
            />
            <button type="submit">Search</button>
          </form>
          <label className="release-filter">
            <span>Status</span>
            <select
              value={filter}
              onChange={(event) => {
                setPage(1);
                setFilter(event.target.value as StatusFilter);
              }}
            >
              <option value="all">All updates</option>
              <option value="draft">Drafts</option>
              <option value="published">Published</option>
            </select>
          </label>
        </div>

        <div className="release-admin-table-head">
          <span>Release</span>
          <span>Updated</span>
          <span>Status</span>
          <span>Actions</span>
        </div>
        {loading && <p className="muted release-admin-state">Loading updates…</p>}
        {!loading && items.length === 0 && (
          <div className="release-admin-empty">
            <Megaphone size={22} />
            <b>No release updates found</b>
            <span>Create a draft and preview it before publishing.</span>
          </div>
        )}
        {items.map((release) => (
          <article className="release-admin-row" key={release.id}>
            <div className="release-admin-summary">
              <span className="release-admin-version">v{release.version}</span>
              <b>{release.title}</b>
              <small>
                {release.entries.length} change{release.entries.length === 1 ? "" : "s"}
                {release.is_featured ? " · Featured" : ""}
              </small>
            </div>
            <span className="release-admin-date">{dateLabel(release.updated_at)}</span>
            <span className={`release-status release-status-${release.status}`}>
              {release.status}
            </span>
            <div className="release-admin-actions">
              <button
                type="button"
                className="release-small-action"
                aria-label={`Preview ${release.title}`}
                title="Preview"
                onClick={() => {
                  setDraft(toDraft(release));
                  setPreviewOpen(true);
                }}
              >
                <Eye size={15} />
              </button>
              <button
                type="button"
                className="release-small-action"
                aria-label={`Edit ${release.title}`}
                title="Edit"
                onClick={() => startEdit(release)}
              >
                <Pencil size={15} />
              </button>
              {release.status === "draft" ? (
                <button
                  type="button"
                  className="release-small-action release-action-publish"
                  aria-label={`Publish ${release.title}`}
                  title="Publish"
                  disabled={working}
                  onClick={() => void runReleaseAction(release, "publish")}
                >
                  <Send size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="release-small-action"
                  aria-label={`Unpublish ${release.title}`}
                  title="Unpublish"
                  disabled={working}
                  onClick={() => void runReleaseAction(release, "unpublish")}
                >
                  <X size={15} />
                </button>
              )}
              <button
                type="button"
                className="release-small-action danger"
                aria-label={`Delete ${release.title}`}
                title="Delete"
                disabled={working}
                onClick={() => void runReleaseAction(release, "delete")}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </article>
        ))}

        {total > PAGE_SIZE && (
          <div className="release-admin-pagination">
            <span>
              Page {page} of {totalPages} · {total} updates
            </span>
            <div>
              <button
                type="button"
                className="secondary-button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {editorOpen && (
        <div className="release-admin-overlay">
          <section
            className="release-editor-modal glass"
            role="dialog"
            aria-modal="true"
            aria-labelledby="release-editor-title"
          >
            <header className="release-editor-header">
              <div>
                <p className="eyebrow">{editing ? "EDIT RELEASE" : "NEW RELEASE"}</p>
                <h2 id="release-editor-title">
                  {editing ? "Update release" : "Create update"}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close editor"
                onClick={() => setEditorOpen(false)}
              >
                <X size={17} />
              </button>
            </header>
            <form onSubmit={saveDraft} className="release-editor-form">
              <div className="release-form-grid">
                <label>
                  <span>Update title</span>
                  <input
                    required
                    maxLength={160}
                    value={draft.title}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, title: event.target.value }))
                    }
                    placeholder="EyerType Performance Improvements"
                  />
                </label>
                <label>
                  <span>Version</span>
                  <input
                    required
                    maxLength={40}
                    value={draft.version}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, version: event.target.value }))
                    }
                    placeholder="1.2.0"
                  />
                </label>
                <label>
                  <span>Release date <small>Optional</small></span>
                  <input
                    type="date"
                    value={draft.release_date}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        release_date: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="release-featured-toggle">
                  <input
                    type="checkbox"
                    checked={draft.is_featured}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        is_featured: event.target.checked,
                      }))
                    }
                  />
                  <span>Feature this update</span>
                </label>
              </div>

              <div className="release-entries-heading">
                <div>
                  <h3>Changes</h3>
                  <p>Add each change separately and choose its category.</p>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      entries: [
                        ...current.entries,
                        { category: "General Update", description: "" },
                      ],
                    }))
                  }
                  disabled={draft.entries.length >= 30}
                >
                  <Plus size={14} /> Add change
                </button>
              </div>
              <div className="release-entry-editors">
                {draft.entries.map((entry, index) => (
                  <EntryEditor
                    key={index}
                    entry={entry}
                    index={index}
                    total={draft.entries.length}
                    onChange={(value) => changeEntry(index, value)}
                    onRemove={() =>
                      setDraft((current) => ({
                        ...current,
                        entries: current.entries.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      }))
                    }
                    onMove={(direction) => moveEntry(index, direction)}
                  />
                ))}
              </div>
              {localError && <p className="error-banner" role="alert">{localError}</p>}
              <footer className="release-editor-footer">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setPreviewOpen(true)}
                >
                  <Eye size={15} /> Preview
                </button>
                <div>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setEditorOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-button" disabled={working}>
                    {working ? "Saving…" : editing ? "Save changes" : "Save draft"}
                  </button>
                </div>
              </footer>
            </form>
          </section>
        </div>
      )}

      {previewOpen && (
        <div
          className="release-admin-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewOpen(false);
          }}
        >
          <section
            className="release-preview-modal glass"
            role="dialog"
            aria-modal="true"
            aria-labelledby="release-preview-title"
          >
            <header className="release-editor-header">
              <div>
                <p className="eyebrow">USER VIEW</p>
                <h2 id="release-preview-title">Release preview</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close preview"
                onClick={() => setPreviewOpen(false)}
              >
                <X size={17} />
              </button>
            </header>
            <ReleaseUpdateCard release={preview} isRead />
            <footer className="release-editor-footer">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setPreviewOpen(false)}
              >
                Back to editor
              </button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}
