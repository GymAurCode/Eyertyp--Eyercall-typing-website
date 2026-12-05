import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import ThemeLogo from "../ThemeLogo";

const LIGHT_LOGO = "/eyertype-assets/illustrations/eyertype-main-logo.png";
const DARK_LOGO = "/eyertype-assets/illustrations/darkthemelogo.png";

describe("ThemeLogo", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-theme");
  });

  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute("data-theme");
  });

  it.each(["arctic", "lavender", "sakura", "light"])(
    "uses the dark-E artwork on the %s palette",
    (theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      render(<ThemeLogo alt="EyerType" />);

      expect(screen.getByRole("img", { name: "EyerType" })).toHaveAttribute(
        "src",
        LIGHT_LOGO,
      );
    },
  );

  it("keeps the white-E artwork on dark palettes", () => {
    document.documentElement.setAttribute("data-theme", "neon-pink");
    render(<ThemeLogo alt="EyerType" />);

    expect(screen.getByRole("img", { name: "EyerType" })).toHaveAttribute(
      "src",
      DARK_LOGO,
    );
  });

  it("switches artwork when the active theme changes", async () => {
    document.documentElement.setAttribute("data-theme", "hacker");
    render(<ThemeLogo alt="EyerType" />);

    expect(screen.getByRole("img", { name: "EyerType" })).toHaveAttribute(
      "src",
      DARK_LOGO,
    );

    document.documentElement.setAttribute("data-theme", "lavender");

    await waitFor(() =>
      expect(screen.getByRole("img", { name: "EyerType" })).toHaveAttribute(
        "src",
        LIGHT_LOGO,
      ),
    );
  });
});