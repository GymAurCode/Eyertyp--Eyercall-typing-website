import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import type { TitleVisualInfo } from "../../lib/types";
import {
  PlayerNameWithTitle,
  ProfilePrestigeAura,
  profilePrestigeClass,
} from "../title-visuals";

const S1_GLOBAL_NO_1: TitleVisualInfo = {
  title_id: "season_global_rank1_1",
  name: "S1 Global No. 1",
  description: "Hold first place for seven verified days.",
  category: "seasonal",
  rarity: "seasonal",
  tier: "season_global_rank1",
  color: "#ff3b4e",
  secondary_color: "#ff8a9a",
  glow: "rgba(255,59,78,0.55)",
  animation: "seasonal-shine",
  season_id: "79af398a-60ef-4e33-bf5a-34626775411a",
  season_number: 1,
  expires_at: null,
};

describe("inline equipped titles", () => {
  it("renders the compact title immediately after the username on one row", () => {
    const { container } = render(
      <PlayerNameWithTitle
        username="1umermughal"
        title={S1_GLOBAL_NO_1}
        size="xs"
      />,
    );

    const row = container.querySelector(".player-name");
    expect(row).not.toBeNull();
    const [name, badge] = Array.from(row!.children);
    expect(name).toHaveClass("player-name__text");
    expect(name).toHaveTextContent("1umermughal");
    expect(badge).toHaveClass("title-badge");
    expect(badge).toHaveAttribute("data-tier", "season_global_rank1");
    expect(badge).toHaveTextContent("S1 Global No. 1");
    expect(row).toHaveTextContent("1umermughalS1 Global No. 1");
    expect(container.querySelectorAll(".title-badge__particles i")).toHaveLength(4);
  });

  it("does not add a badge when no title is equipped", () => {
    const { container } = render(<PlayerNameWithTitle username="nova" title={null} />);

    expect(container.querySelector(".player-name")).toHaveTextContent("nova");
    expect(container.querySelector(".title-badge")).toBeNull();
  });

  it("does not expose synthetic ownership in the public title badge", () => {
    const { container } = render(
      <PlayerNameWithTitle
        username="1umermughal"
        title={{ ...S1_GLOBAL_NO_1, is_synthetic: true }}
        size="xs"
      />,
    );

    expect(container.querySelector(".title-badge")).toHaveTextContent(
      "S1 Global No. 1",
    );
    expect(container.querySelector(".title-badge__synthetic")).toBeNull();
    expect(container).not.toHaveTextContent("Seeded");
  });

  it("gives the two seasonal prestige titles their profile aura", () => {
    expect(profilePrestigeClass(S1_GLOBAL_NO_1)).toContain(
      "profile-card--prestige--season",
    );
    expect(
      profilePrestigeClass({
        ...S1_GLOBAL_NO_1,
        tier: "season_champion",
        name: "S1 Global Champion",
        color: "#ffd166",
      }),
    ).toContain("profile-card--prestige--champion");
    expect(profilePrestigeClass({ ...S1_GLOBAL_NO_1, tier: "global_rank2" })).toBe(
      "",
    );

    const { container } = render(
      <ProfilePrestigeAura
        title={{ ...S1_GLOBAL_NO_1, tier: "season_champion" }}
      />,
    );
    expect(container.querySelector(".profile-prestige-aura--champion")).not.toBeNull();
    expect(container.querySelector(".profile-prestige-aura__orbit")).not.toBeNull();
  });
});
