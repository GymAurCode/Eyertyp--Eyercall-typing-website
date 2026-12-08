/**
 * The garage: the first screen of the game.
 *
 * The properties that matter are that the race does not start by itself, that
 * the car the player equips is the car the race uses, and that the shop cannot
 * be cheated.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Garage from "../Garage";
import { useCarRaceStore } from "../carRaceStore";
import { CAR_SKINS } from "../carSkins";
import carRaceCss from "../carRace.css?raw";

function renderGarage(props: Partial<React.ComponentProps<typeof Garage>> = {}) {
  const defaults = {
    onExit: vi.fn(),
    online: true,
  };

  return {
    ...render(
      <MemoryRouter>
        <Garage {...defaults} {...props} />
      </MemoryRouter>,
    ),
    props: { ...defaults, ...props },
  };
}

beforeEach(() => {
  localStorage.clear();
  useCarRaceStore.setState({
    unlocked: [],
    owned: [],
    selected: "simple-01",
    credits: 0,
    races: 0,
    wins: 0,
    bestWpm: 0,
    lastSettings: null,
    soundEnabled: true,
  });
});

describe("the garage", () => {
  it("is the first screen, with the navigation the brief asks for", () => {
    renderGarage();

    const tabs = screen.getByRole("tablist", { name: /garage/i });
    const names = within(tabs)
      .getAllByRole("tab")
      .map((el) => el.textContent ?? "");
    expect(names.join(" ")).toMatch(/My Cars/);
    expect(names.join(" ")).toMatch(/Car Shop/);
    expect(names.join(" ")).toMatch(/Race/);
  });

  it("previews the selected car, by name", () => {
    useCarRaceStore.setState({ selected: "simple-07" });
    renderGarage();
    expect(screen.getByRole("heading", { name: "Violet" })).toBeInTheDocument();
  });

  it("has a visible Start Race button", () => {
    renderGarage();
    expect(screen.getByRole("button", { name: /start race/i })).toBeInTheDocument();
  });

  it("has a way back to the games list", () => {
    const { props } = renderGarage();
    fireEvent.click(screen.getByRole("button", { name: /back to games/i }));
    expect(props.onExit).toHaveBeenCalled();
  });

  it("shows the player's credit balance", () => {
    useCarRaceStore.setState({ credits: 1234 });
    renderGarage();
    expect(screen.getByText("1,234")).toBeInTheDocument();
  });
});

describe("my cars", () => {
  it("lists only the cars the player owns", () => {
    useCarRaceStore.setState({ credits: 10_000, owned: ["premium-01"] });
    renderGarage();

    const panel = screen.getByRole("tabpanel");
    // The owned cars, and not the ones they do not have.
    expect(panel.textContent).toContain("Glacier");
    expect(panel.textContent).toContain("Platinum");
    expect(panel.textContent).not.toContain("Scarlet");
    expect(panel.textContent).not.toContain("Sapphire");
  });

  it("equips a car when it is chosen", () => {
    useCarRaceStore.setState({ owned: ["premium-01"] });
    renderGarage();

    const panel = screen.getByRole("tabpanel");
    const tiles = [...panel.querySelectorAll(".crk-car-tile")] as HTMLElement[];
    const platinum = tiles.find((t) => t.textContent?.includes("Platinum"))!;
    fireEvent.click(within(platinum).getByRole("button", { name: "Equip" }));

    expect(useCarRaceStore.getState().selected).toBe("premium-01");
  });

  it("marks the equipped car", () => {
    useCarRaceStore.setState({ owned: ["premium-01"] });
    renderGarage();

    const panel = screen.getByRole("tabpanel");
    const tiles = [...panel.querySelectorAll(".crk-car-tile")] as HTMLElement[];
    const glacier = tiles.find((t) => t.textContent?.includes("Glacier"))!;
    expect(glacier.getAttribute("data-state")).toBe("equipped");
  });
});

describe("the shop", () => {
  function openShop() {
    renderGarage();
    fireEvent.click(screen.getByRole("tab", { name: /car shop/i }));
    return screen.getByRole("tabpanel");
  }

  it("shows every car, with its real picture", () => {
    const panel = openShop();
    const images = panel.querySelectorAll("img");
    expect(images.length).toBe(CAR_SKINS.length);
  });

  it("turns premium car images and their shine to face forward", () => {
    const panel = openShop();
    const tiles = [...panel.querySelectorAll(".crk-car-tile")] as HTMLElement[];
    const platinum = tiles.find((tile) => tile.textContent?.includes("Platinum"))!;
    const glacier = tiles.find((tile) => tile.textContent?.includes("Glacier"))!;

    expect(platinum.querySelector(".crk-car")).toHaveAttribute("data-tier", "premium");
    expect(glacier.querySelector(".crk-car")).toHaveAttribute("data-tier", "simple");
    expect(carRaceCss).toMatch(
      /\.crk-car\[data-tier="premium"\]\s+\.crk-car-img,\s*\.crk-car\[data-tier="premium"\]\s+\.crk-car-shine\s*\{\s*rotate:\s*180deg/s,
    );
  });

  it("prices a premium car and offers to buy it", () => {
    useCarRaceStore.setState({ credits: 10_000 });
    const panel = openShop();
    expect(panel.textContent).toContain("250 credits");
    expect(within(panel).getAllByRole("button", { name: /^buy$/i }).length).toBeGreaterThan(0);
  });

  it("will not let the player buy a car they cannot afford", () => {
    useCarRaceStore.setState({ credits: 10 });
    const panel = openShop();
    const buy = within(panel).getAllByRole("button", { name: /need \d+ more/i })[0];
    expect(buy).toBeDisabled();
  });

  it("buys a car the player can afford, and takes the credits", () => {
    useCarRaceStore.setState({ credits: 1000 });
    const panel = openShop();

    const tiles = [...panel.querySelectorAll(".crk-car-tile")] as HTMLElement[];
    const platinum = tiles.find((t) => t.textContent?.includes("Platinum"))!;
    fireEvent.click(within(platinum).getByRole("button", { name: /^buy$/i }));

    const state = useCarRaceStore.getState();
    expect(state.owned).toContain("premium-01");
    expect(state.credits).toBe(1000 - 250);
    /* And the new car is the one they drive. */
    expect(state.selected).toBe("premium-01");
  });

  it("explains what a locked car takes to open", () => {
    const panel = openShop();
    expect(panel.textContent).toMatch(/Complete 3 races/);
    expect(panel.textContent).toMatch(/Win a race/);
    expect(panel.textContent).toMatch(/Reach 50 WPM/);
  });

  it("does not offer a locked car for sale", () => {
    useCarRaceStore.setState({ credits: 10_000 });
    const panel = openShop();
    /* Only the premium cars have a price, and only they get a Buy button. */
    const buys = within(panel).getAllByRole("button", { name: /^buy$/i });
    expect(buys.length).toBe(CAR_SKINS.filter((c) => c.tier === "premium").length);
  });
});

describe("the race tab", () => {
  it("offers the three modes", () => {
    renderGarage();
    fireEvent.click(screen.getByRole("tab", { name: /^race$/i }));

    const modes = screen.getByRole("radiogroup", { name: /race mode/i });
    const names = within(modes)
      .getAllByRole("radio")
      .map((el) => el.textContent ?? "");
    expect(names.join(" ")).toMatch(/VS Bot/);
    expect(names.join(" ")).toMatch(/Multiplayer/);
    expect(names.join(" ")).toMatch(/Practice/);
  });

  it("will not start a multiplayer race without the server", () => {
    renderGarage({ online: false });
    fireEvent.click(screen.getByRole("tab", { name: /^race$/i }));
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: /race mode/i }))
        .getAllByRole("radio")
        .find((el) => /Multiplayer/.test(el.textContent ?? "")) as HTMLElement,
    );

    expect(screen.getByRole("button", { name: /start race/i })).toBeDisabled();
    expect(screen.getAllByText(/needs the race server/i).length).toBeGreaterThan(0);
  });
});
