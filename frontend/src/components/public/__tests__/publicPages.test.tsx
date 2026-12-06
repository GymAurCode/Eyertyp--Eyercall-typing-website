/**
 * Functional QA for the three public routes.
 *
 * The visual material is verified through the source-level style contracts and
 * a build; this file verifies that the redesign did not sever navigation,
 * persisted theme selection, the IELTS coming-soon notification, or the
 * requested contact and footer links.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { DEFAULT_SETTINGS, useSettingsStore } from "../../../stores/settingsStore";
import { applyTheme } from "../../../themes";
import PublicLayout from "../../../layouts/PublicLayout";
import HomePage from "../../../pages/HomePage";
import AboutPage from "../../../pages/AboutPage";
import ContactPage from "../../../pages/ContactPage";
import PrivacyPolicyPage from "../../../pages/PrivacyPolicyPage";
import TermsPage from "../../../pages/TermsPage";

function renderPublicRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="privacy" element={<PrivacyPolicyPage />} />
          <Route path="terms" element={<TermsPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  applyTheme("dark");
  useSettingsStore.setState({
    settings: { ...DEFAULT_SETTINGS, theme: "dark" },
    loaded: true,
    loading: false,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("public shell", () => {
  it("renders the shared navigation and marks the current route", () => {
    const { container } = renderPublicRoute("/about");

    const publicNav = screen.getByRole("navigation", {
      name: "Public navigation",
    });
    expect(within(publicNav).getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(within(publicNav).getByRole("link", { name: "About" })).toHaveClass(
      "is-active",
    );
    expect(within(publicNav).getByRole("link", { name: "Contact" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open App/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(container.querySelectorAll(".public-mesh-layer")).toHaveLength(2);
    expect(publicNav).toHaveClass("public-nav");
    expect(publicNav).not.toHaveClass("pub-glass");
    expect(publicNav.querySelector(".public-brand-mark img")).toHaveAttribute(
      "src",
      "/eyertype-assets/illustrations/darkthemelogo.png",
    );
    expect(within(publicNav).getByRole("link", { name: "Home" })).toHaveClass(
      "public-nav-link",
    );
    expect(container.querySelector(".public-footer")).not.toHaveClass("pub-glass");
    expect(
      container.querySelector(".public-footer-logo img"),
    ).toHaveAttribute("src", "/eyertype-assets/illustrations/darkthemelogo.png");
    const practiceNav = screen.getByRole("navigation", {
      name: "Practice links",
    });
    expect(within(practiceNav).getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(within(practiceNav).getByRole("link", { name: "Typing test" })).toHaveAttribute(
      "href",
      "/test",
    );
    const exploreNav = screen.getByRole("navigation", {
      name: "Company links",
    });
    expect(within(exploreNav).getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(exploreNav).getByRole("link", { name: "About" })).toHaveAttribute(
      "href",
      "/about",
    );
    expect(within(exploreNav).getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(
      within(exploreNav).getByRole("link", { name: "Privacy Policy" }),
    ).toHaveAttribute("href", "/privacy");
    expect(
      within(exploreNav).getByRole("link", { name: "Terms & Conditions" }),
    ).toHaveAttribute("href", "/terms");
    expect(container.querySelector(".public-footer")).toHaveTextContent(
      "© 2026 EyerType. All rights reserved.",
    );
    expect(
      container.querySelector(".public-main-content")?.lastElementChild,
    ).not.toHaveClass("public-footer");
    expect(container.querySelector(".public-shell")?.lastElementChild).toHaveClass(
      "public-footer",
    );
    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "eyercall@gmail.com" })).toHaveAttribute(
      "href",
      "mailto:eyercall@gmail.com",
    );
    expect(footer.getByRole("link", { name: "eyercall.com" })).toHaveAttribute(
      "href",
      "https://eyercall.com",
    );
    expect(footer.getByText("A product by EyerCall")).toBeInTheDocument();
  });

  it("toggles the public stage between light and dark and persists the choice", () => {
    const { container } = renderPublicRoute("/");
    const shell = container.querySelector(".public-shell");

    expect(shell).toHaveAttribute("data-public-theme", "dark");
    expect(
      screen.getByRole("button", { name: "Switch to light theme" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Switch to light theme" }),
    );

    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(shell).toHaveAttribute("data-public-theme", "light");
    expect(
      JSON.parse(localStorage.getItem("typeforge.settings") ?? "{}").theme,
    ).toBe("light");
    expect(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );

    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(shell).toHaveAttribute("data-public-theme", "dark");
    expect(
      JSON.parse(localStorage.getItem("typeforge.settings") ?? "{}").theme,
    ).toBe("dark");
  });
});

describe("Home", () => {
  it("keeps the simplified hero with two flat product actions", () => {
    const { container } = renderPublicRoute("/");

    expect(
      screen.getByRole("heading", { level: 1 }),
    ).toHaveTextContent(/Typing practice,\s*made simple\./);
    expect(container.querySelector(".public-hero-animation")).toBeInTheDocument();
    expect(container.querySelector(".public-hero")).not.toHaveClass("pub-glass");
    expect(container.querySelector(".public-hero-art .pub-glass")).not.toBeInTheDocument();
    expect(container.querySelector(".hero-promo-box")).not.toBeInTheDocument();

    const productActions = container.querySelector(
      ".public-hero-product-actions",
    );
    expect(productActions?.children).toHaveLength(2);
    expect(
      within(productActions as HTMLElement).getByRole("link", {
        name: "EyerType",
      }),
    ).toHaveAttribute("href", "/dashboard");
    expect(
      within(productActions as HTMLElement).getByRole("button", {
        name: "IELTS",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Start typing/i }),
    ).toHaveAttribute("href", "/test");
    expect(container.querySelector(".public-hero-actions .pub-glass")).not.toBeInTheDocument();

    for (const removed of [
      "Type. Learn. Improve.",
      "Speed Tests",
      "Live Progress",
    ]) {
      expect(screen.queryByText(removed)).not.toBeInTheDocument();
    }
  });

  it("replaces the old promotional sections with five horizontal feature rows", () => {
    const { container } = renderPublicRoute("/");

    const rows = container.querySelectorAll(".public-feature-row");
    expect(rows).toHaveLength(5);

    const expected = [
      {
        title: "Typing Test",
        href: "/test",
        copy: /timed, word-count, quote, or custom-text tests/i,
      },
      {
        title: "Competition",
        href: "/leaderboard",
        copy: /EyerType leaderboard/i,
      },
      {
        title: "Multiplayer",
        href: "/multiplayer",
        copy: /real-time typing battles/i,
      },
      {
        title: "Structured Lessons",
        href: "/learn",
        copy: /guided lessons, key drills, and progress-based practice/i,
      },
      {
        title: "Custom Mode",
        href: "/test",
        copy: /choose a test duration or word count/i,
      },
    ];

    expected.forEach((card, index) => {
      const row = rows[index] as HTMLElement;
      expect(row).toHaveAttribute("href", card.href);
      expect(row).not.toHaveAttribute("target", "_blank");
      expect(row).not.toHaveAttribute("rel", "noopener noreferrer");
      expect(within(row).getByText(card.title)).toBeInTheDocument();
      expect(within(row).getByText(card.copy)).toBeInTheDocument();
      expect(row.querySelector("img")).toHaveAttribute("alt");
    });

    for (const removed of [
      "How practice works",
      "Practice modes",
      "Measure what matters",
      "One loop, repeated until typing feels automatic.",
      "A session for the way you want to practise.",
      "Numbers that describe the run you just finished.",
    ]) {
      expect(screen.queryByText(removed)).not.toBeInTheDocument();
    }
    expect(container.querySelector(".public-journey")).not.toBeInTheDocument();
    expect(container.querySelector(".public-products")).not.toBeInTheDocument();
  });

  it("shows a timed coming-soon island instead of opening a modal", () => {
    renderPublicRoute("/");

    fireEvent.click(
      screen.getByRole("button", { name: "IELTS" }),
    );

    expect(screen.getByRole("status")).toHaveTextContent("Coming Soon");
    expect(screen.getByRole("status")).not.toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.queryByText("IELTS Practice is on its way."),
    ).not.toBeInTheDocument();
  });
});

describe("About", () => {
  it("keeps the brand story and presents mission and vision cards", () => {
    const { container } = renderPublicRoute("/about");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /About EyerType/i,
    );
    expect(container.querySelector(".public-about-page")).toBeInTheDocument();
    expect(container.querySelector(".public-about-hero")).toBeInTheDocument();
    expect(screen.getByText(/created by EyerCall/i)).toBeInTheDocument();
    expect(
      container.querySelector(".public-about-intro h2"),
    ).toHaveTextContent(/typing confidence/i);

    const cards = container.querySelectorAll(".public-about-card");
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveClass("pub-glass");
    expect(cards[1]).toHaveClass("pub-glass");
    expect(
      screen.getByRole("heading", { name: "Our Mission" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Our Vision" }),
    ).toBeInTheDocument();
    expect(cards[0]).toHaveTextContent(/accuracy/i);
    expect(cards[1]).toHaveTextContent(/accessible/i);

    const heroArt = container.querySelector(".public-about-hero-art");
    expect(heroArt).toBeInTheDocument();
    expect(
      heroArt?.querySelector('[data-about-logo="3d"]'),
    ).toBeInTheDocument();
  });

  it("links each practice area and explains audience and scoring", () => {
    const { container } = renderPublicRoute("/about");

    const grid = container.querySelector(".public-about-practice-grid");
    expect(grid).toBeInTheDocument();
    expect(
      within(grid as HTMLElement)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/test", "/learn", "/learn/urdu", "/leaderboard"]);
    expect(
      screen.getByRole("link", { name: "multiplayer rooms" }),
    ).toHaveAttribute("href", "/multiplayer");

    expect(
      screen.getByRole("heading", { name: "Who it is for" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "How your results are measured" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/server replays your keystrokes/i)).toBeInTheDocument();
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
    expect(screen.getByText(/Correct characters divided by five/i)).toBeInTheDocument();
  });
});

describe("Policies", () => {
  it("renders a substantive privacy notice with current storage and advertising disclosures", () => {
    renderPublicRoute("/privacy");

    expect(
      screen.getByRole("heading", { name: "Privacy Policy", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Information we handle" })).toBeInTheDocument();
    expect(screen.getByText(/bcrypt hashes/i)).toBeInTheDocument();
    expect(screen.getByText(/local storage/i)).toBeInTheDocument();
    expect(screen.getByText(/does not currently have a third-party analytics provider/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Contact messages" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Advertising" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Google Ads Settings/i }),
    ).toHaveAttribute("href", "https://adssettings.google.com");
    expect(
      within(screen.getByRole("article")).getAllByRole("link", {
        name: "eyercall@gmail.com",
      }),
    ).toHaveLength(2);
  });

  it("renders terms covering service use, fair play, intellectual property, and limits", () => {
    renderPublicRoute("/terms");

    expect(
      screen.getByRole("heading", { name: "Terms & Conditions", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Using EyerType" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Fair use and results" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Content and intellectual property" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Service limitations" })).toBeInTheDocument();
    expect(screen.getByText(/Coming Soon/i)).toBeInTheDocument();
  });
});

describe("Contact", () => {
  it("shows the animation, three-field form, and website link", () => {
    const { container } = renderPublicRoute("/contact");

    const contactPage = container.querySelector(".public-contact-page");
    const contactLayout = contactPage?.querySelector(".public-contact-layout");
    expect(contactLayout?.querySelector(".public-contact-copy")).toBeInTheDocument();
    expect(contactLayout?.querySelector(".public-contact-card")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /Get in touch/i })).toBeInTheDocument();
    expect(screen.queryByText(/Let's Grow Together|Have a question, suggestion/i)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Animated growth illustration" })).toBeInTheDocument();
    expect(container.querySelector(".public-growth-lottie svg")).toBeInTheDocument();
    const form = screen.getByRole("form", { name: "Send a message" });
    expect(within(form).getByLabelText("Name")).toBeRequired();
    expect(within(form).getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(within(form).getByLabelText("Email")).toBeRequired();
    expect(within(form).getByLabelText("Message").tagName).toBe("TEXTAREA");
    expect(within(form).getByLabelText("Message")).toBeRequired();
    expect(form.querySelectorAll("input, textarea")).toHaveLength(3);
    expect(
      within(form).getByRole("link", { name: "eyercall@gmail.com" }),
    ).toHaveAttribute("href", "mailto:eyercall@gmail.com");
    expect(screen.getByRole("link", { name: "https://eyercall.com" })).toHaveAttribute(
      "href",
      "https://eyercall.com",
    );
  });

  it("validates and prepares a prefilled email from the submitted message", () => {
    renderPublicRoute("/contact");
    const form = screen.getByRole("form", { name: "Send a message" });

    fireEvent.submit(form);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please complete all fields with a valid email address.",
    );

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "  Alex Example  " },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "alex@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "I'd like to learn more." },
    });
    fireEvent.submit(form);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Your message is ready. Open your email app to send it.",
    );
    const emailLink = screen.getByRole("link", { name: "Open email app" });
    expect(emailLink).toHaveAttribute(
      "href",
      expect.stringContaining("mailto:eyercall@gmail.com?"),
    );
    expect(decodeURIComponent(emailLink.getAttribute("href") ?? "")).toContain(
      "Name: Alex Example",
    );
    expect(decodeURIComponent(emailLink.getAttribute("href") ?? "")).toContain(
      "Email: alex@example.com",
    );
    expect(decodeURIComponent(emailLink.getAttribute("href") ?? "")).toContain(
      "I'd like to learn more.",
    );
  });
});
