import type { ReactNode } from "react";
import type { ReleaseUpdate } from "../../api/releaseUpdates";
import "../../styles/release-updates.css";

function renderInline(text: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*)/g;
  const parts = text.split(tokenPattern);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("__") && part.endsWith("__")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

export function SafeReleaseDescription({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split(/\r?\n/);
  let list: string[] = [];

  const flushList = () => {
    if (list.length) {
      blocks.push(
        <ul key={`list-${blocks.length}`}>
          {list.map((line, index) => (
            <li key={index}>{renderInline(line)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };

  lines.forEach((line) => {
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet) {
      list.push(bullet[1]);
      return;
    }
    flushList();
    if (line.trim()) {
      blocks.push(<p key={`line-${blocks.length}`}>{renderInline(line)}</p>);
    }
  });
  flushList();

  return <div className="release-description">{blocks}</div>;
}

export function ReleaseUpdateCard({
  release,
  isRead = false,
  onMarkRead,
}: {
  release: ReleaseUpdate;
  isRead?: boolean;
  onMarkRead?: () => void;
}) {
  const date = release.release_date ?? release.published_at;

  return (
    <article
      className={`release-card${release.is_featured ? " is-featured" : ""}`}
      data-release-id={release.id}
    >
      <header className="release-card-header">
        <div>
          <p className="release-version">
            <span>v{release.version}</span>
            {release.is_featured && <span className="release-featured">Featured</span>}
            {!isRead && <span className="release-unread-label">Unread</span>}
          </p>
          <h2>{release.title}</h2>
        </div>
        {date && (
          <time className="release-date" dateTime={date}>
            {new Date(date).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </time>
        )}
      </header>

      <div className="release-entries">
        {release.entries.map((entry, index) => (
          <section
            className="release-entry"
            key={entry.id ?? `${release.id}-${index}`}
          >
            <span className={`release-category release-category-${entry.category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
              {entry.category}
            </span>
            <SafeReleaseDescription text={entry.description} />
          </section>
        ))}
      </div>

      {onMarkRead && !isRead && (
        <footer className="release-card-footer">
          <button type="button" className="release-read-button" onClick={onMarkRead}>
            Mark as read
          </button>
        </footer>
      )}
    </article>
  );
}
