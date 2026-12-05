import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { Card, EmptyState, Skeleton } from "./index";

/**
 * Standard page shell: consistent max-width, padding and vertical rhythm for
 * every route, so pages never re-declare their own container.
 */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <div className="container">{children}</div>
    </div>
  );
}

export interface PageHeaderProps {
  icon: ReactNode;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ icon, title, subtitle, actions }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className="min-w-0">
        <h1 className="page-title">
          <span className="page-title-icon" aria-hidden="true">
            {icon}
          </span>
          {title}
        </h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

/**
 * Gate for authenticated pages. Renders the supplied children only when a user
 * is signed in, otherwise a sign-in prompt — so no page re-implements it.
 */
export function RequireAuth({
  isAuthenticated,
  children,
  what,
}: {
  isAuthenticated: boolean;
  children: ReactNode;
  /** Noun phrase describing the data, e.g. "your statistics". */
  what: string;
}) {
  if (isAuthenticated) return <>{children}</>;

  return (
    <PageShell>
      <Card>
        <EmptyState
          icon={<Lock size={20} aria-hidden="true" />}
          title={`Sign in to view ${what}`}
          body="Your results are tied to your account, so you need to be signed in to see them."
          action={
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Link to="/login" className="btn btn-primary">
                Log in
              </Link>
              <Link to="/register" className="btn btn-secondary">
                Create an account
              </Link>
            </div>
          }
        />
      </Card>
    </PageShell>
  );
}

/** Skeleton block used while a page's primary data is in flight. */
export function LoadingBlock({
  lines = 3,
  height = 64,
  label = "Loading",
}: {
  lines?: number;
  height?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div className="flex flex-col gap-3">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton
            key={i}
            height={height}
            className={i === lines - 1 ? "w-2/3" : "w-full"}
          />
        ))}
      </div>
    </div>
  );
}

/** Placeholder grid used by card-based pages while loading. */
export function LoadingGrid({ count = 6, height = 120 }: { count?: number; height?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-4 lg:grid-cols-3"
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={height} />
      ))}
    </div>
  );
}

/** Consistent inline error with a retry affordance. */
export function ErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="notice notice-danger" role="alert">
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
