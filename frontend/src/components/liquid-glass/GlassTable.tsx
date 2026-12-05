import type { ReactNode } from "react";

export interface GlassTableProps {
  children: ReactNode;
  className?: string;
  /** Enable sticky header. */
  stickyHeader?: boolean;
}

export function GlassTable({
  children,
  className = "",
}: GlassTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className={`lg-table ${className}`.trim()}>
        {children}
      </table>
    </div>
  );
}

export interface GlassTableHeaderProps {
  children: ReactNode;
}

export function GlassTableHeader({ children }: GlassTableHeaderProps) {
  return <thead>{children}</thead>;
}

export interface GlassTableBodyProps {
  children: ReactNode;
}

export function GlassTableBody({ children }: GlassTableBodyProps) {
  return <tbody>{children}</tbody>;
}

export interface GlassTableHeadCellProps {
  children: ReactNode;
  className?: string;
}

export function GlassTableHeadCell({
  children,
  className = "",
}: GlassTableHeadCellProps) {
  return (
    <th className={`${className}`.trim()}>{children}</th>
  );
}

export interface GlassTableCellProps {
  children: ReactNode;
  className?: string;
  numeric?: boolean;
}

export function GlassTableCell({
  children,
  className = "",
  numeric = false,
}: GlassTableCellProps) {
  return (
    <td className={`${numeric ? "lg-table-num" : ""} ${className}`.trim()}>
      {children}
    </td>
  );
}

export interface GlassTableRowProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}

export function GlassTableRow({ children, className = "", onClick }: GlassTableRowProps) {
  return (
    <tr className={className} onClick={onClick} role="row" style={{ cursor: onClick ? "pointer" : undefined }}>
      {children}
    </tr>
  );
}
