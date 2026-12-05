import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface ToolbarDropdownOption {
  value: string;
  label: string;
  description?: string;
}

interface ToolbarDropdownProps {
  /** Short visible field name, for example "Mode" or "Duration". */
  label: string;
  /** The value currently shown on the trigger. */
  valueLabel: string;
  value: string;
  options: ToolbarDropdownOption[];
  onSelect: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Compact listbox used by the typing-test toolbar. It supports pointer and
 * keyboard use: Arrow keys move, Home/End jump, Enter or Space chooses, and
 * Escape closes and returns focus to the trigger.
 */
export default function ToolbarDropdown({
  label,
  valueLabel,
  value,
  options,
  onSelect,
  disabled = false,
  ariaLabel,
  className,
}: ToolbarDropdownProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const listId = useId();

  const selectedIndex = options.findIndex((option) => option.value === value);

  const focusOption = (index: number) => {
    setActiveIndex(index);
    optionRefs.current[index]?.focus();
  };

  const openList = (index = selectedIndex >= 0 ? selectedIndex : 0) => {
    if (disabled) return;
    setActiveIndex(index);
    setOpen(true);
  };

  const closeList = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const choose = (next: string) => {
    setOpen(false);
    onSelect(next);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    optionRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openList(event.key === "ArrowUp" ? options.length - 1 : undefined);
    }
  };

  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusOption((activeIndex + 1) % options.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusOption((activeIndex - 1 + options.length) % options.length);
        break;
      case "Home":
        event.preventDefault();
        focusOption(0);
        break;
      case "End":
        event.preventDefault();
        focusOption(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(options[activeIndex].value);
        break;
      case "Escape":
        event.preventDefault();
        closeList();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div
      className={`toolbar-dropdown${className ? ` ${className}` : ""}`}
      ref={rootRef}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`toolbar-dropdown__trigger${open ? " is-open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel ? `${ariaLabel}: ${valueLabel}` : undefined}
        disabled={disabled}
        onClick={() => (open ? closeList(false) : openList())}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="toolbar-dropdown__label">{label}</span>
        <strong className="toolbar-dropdown__value">{valueLabel}</strong>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className="toolbar-dropdown__chevron"
        />
      </button>

      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel ?? label}
          className="toolbar-dropdown__list"
          onKeyDown={onListKeyDown}
        >
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <div
                key={option.value}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                role="option"
                aria-selected={selected}
                tabIndex={-1}
                className={`toolbar-dropdown__option${index === activeIndex ? " is-active" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(option.value)}
              >
                <span className="toolbar-dropdown__option-copy">
                  <span>{option.label}</span>
                  {option.description && <small>{option.description}</small>}
                </span>
                {selected && <Check size={13} aria-hidden="true" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}