import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import TestToolbar from "../TestToolbar";
import { useSettingsStore } from "../../../stores/settingsStore";
import { useTestConfig } from "../../../stores/testConfigStore";

describe("TestToolbar language and difficulty", () => {
  beforeEach(() => {
    useSettingsStore.getState().set({ language: "en", word_list: "en_1k" });
    useTestConfig.getState().setMode("time");
    useTestConfig.getState().setTimePreset(60);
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

describe("TestToolbar dropdown controls", () => {
  beforeEach(() => {
    useTestConfig.getState().setMode("time");
    useTestConfig.getState().setTimePreset(60);
  });

  it("changes the test mode from the mode listbox", async () => {
    render(<TestToolbar />);

    fireEvent.click(screen.getByRole("button", { name: "Test mode: Time" }));
    fireEvent.click(screen.getByRole("option", { name: "Words" }));

    expect(useTestConfig.getState().mode).toBe("words");
    expect(
      await screen.findByRole("button", { name: /Test length in words/ }),
    ).toBeInTheDocument();
  });

  it("changes the duration from the duration listbox", () => {
    render(<TestToolbar />);

    fireEvent.click(screen.getByRole("button", { name: "Test duration: 60s" }));
    fireEvent.click(screen.getByRole("option", { name: "30 seconds" }));

    expect(useTestConfig.getState().timePreset).toBe(30);
    expect(useTestConfig.getState().resolvedTime).toBe(30);
  });
});
