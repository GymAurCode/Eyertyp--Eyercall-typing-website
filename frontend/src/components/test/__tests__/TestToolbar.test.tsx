import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import TestToolbar from "../TestToolbar";
import { useSettingsStore } from "../../../stores/settingsStore";

describe("TestToolbar language and difficulty", () => {
  beforeEach(() => {
    useSettingsStore.getState().set({ language: "en", word_list: "en_1k" });
  });

  it("switches language and keeps the selected word list valid for it", () => {
    render(<TestToolbar />);

    fireEvent.change(screen.getByRole("combobox", { name: "Test language" }), {
      target: { value: "ur" },
    });

    expect(useSettingsStore.getState().settings.language).toBe("ur");
    expect(useSettingsStore.getState().settings.word_list).toBe("ur_1k");

    fireEvent.change(
      screen.getByRole("combobox", { name: "Word list difficulty" }),
      { target: { value: "ur_long" } },
    );

    expect(useSettingsStore.getState().settings.word_list).toBe("ur_long");
  });
});
