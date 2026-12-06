import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { GlassButton } from "./GlassButton";

export interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}

const SIZE = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-lg" } as const;

export function GlassModal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: GlassModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="lg-modal-overlay fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4"
      style={{ background: "var(--overlay)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`lg-modal-panel w-full ${SIZE[size]} flex flex-col`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
      >
        <div className="lg-modal-header">
          <div className="min-w-0">
            <h3 className="lg-modal-title">{title}</h3>
            {description && <p className="lg-modal-description">{description}</p>}
          </div>
          <GlassButton
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={16} />
          </GlassButton>
        </div>

        {children && <div className="lg-modal-body">{children}</div>}

        {footer && (
          <div className="lg-modal-footer">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
