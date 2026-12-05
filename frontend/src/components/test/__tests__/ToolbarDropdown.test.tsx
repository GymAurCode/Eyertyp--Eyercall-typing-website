import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ToolbarDropdown from "../ToolbarDropdown";

const OPTIONS = [
  { value: "time", label: "Time" },
  { value: "words", label: "Words" },
  { value: "quote", label: "Quote" },
];

function renderDropdown(overrides: Partial<React.ComponentProps<typeof ToolbarDropdown>> = {}) {
  const onSelect = vi.fn();
  const view = render(
    <ToolbarDropdown
      label="Mode"
      ariaLabel="Test mode"
      value="time"
      valueLabel="Time"
      options={OPTIONS}
      onSelect={onSelect}
      {...overrides}
    />,
  );
  return { ...view, onSelect };
}

describe("ToolbarDropdown", () => {
  it("exposes a collapsed listbox trigger and opens on click", () => {
    renderDropdown();

    const trigger = screen.getByRole("button", { name: "Test mode: Time" });
    expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("listbox", { name: "Test mode" })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(screen.getByRole("option", { name: "Time" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("selects with the keyboard and returns focus to the trigger", () => {
    const { onSelect } = renderDropdown();
    const trigger = screen.getByRole("button", { name: "Test mode: Time" });

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("option", { name: "Time" }), {
      key: "ArrowDown",
    });
    fireEvent.keyDown(screen.getByRole("option", { name: "Words" }), {
      key: "Enter",
    });

    expect(onSelect).toHaveBeenCalledWith("words");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("closes on Escape and on an outside pointer press", () => {
    renderDropdown();
    const trigger = screen.getByRole("button", { name: "Test mode: Time" });

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("option", { name: "Time" }), {
      key: "Escape",
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
