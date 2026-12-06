import type { ReactNode } from "react";

export interface GlassDropdownProps {
  open: boolean;
  onClose: () => void;
  align?: "left" | "right";
  children: ReactNode;
  header?: ReactNode;
  className?: string;
}

export function GlassDropdown({
  open,
  align = "right",
  children,
  header,
  className,
}: GlassDropdownProps) {
  if (!open) return null;

  return (
    <div
      className={`lg-menu fixed z-[var(--z-dropdown)] ${
        align === "right" ? "right-0" : "left-0"
      } top-full mt-2 min-w-[220px] p-2 pointer-events-auto${className ? ` ${className}` : ""}`}
    >
      {header && (
        <div className="lg-menu-header">
          <div className="min-w-0">{header}</div>
        </div>
      )}

      <div className="lg-menu">{children}</div>
    </div>
  );
}

export interface GlassDropdownItemProps {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  href?: string;
  isActive?: boolean;
}

export function GlassDropdownItem({
  children,
  onClick,
  disabled = false,
  className = "",
  href,
  isActive = false,
}: GlassDropdownItemProps) {
  const handleClick = (e: React.MouseEvent) => {
    if (disabled) {
      e.preventDefault();
      return;
    }
    onClick?.();
  };

  const Tag = href ? "a" : "button";

  return (
    <Tag
      href={href}
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      className={`lg-menu-item ${className}`.trim()}
      data-active={isActive || undefined}
    >
      {children}
    </Tag>
  );
}

export function GlassDropdownSeparator() {
  return <div className="lg-menu-sep" aria-hidden="true" />;
}
