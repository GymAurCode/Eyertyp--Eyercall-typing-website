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
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { DEFAULT_SETTINGS, useSettingsStore } from "../../../stores/settingsStore";
import PublicLayout from "../../../layouts/PublicLayout";
import HomePage from "../../../pages/HomePage";
import AboutPage from "../../../pages/AboutPage";
import ContactPage from "../../../pages/ContactPage";

function renderPublicRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="contact" element={<ContactPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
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

  it("stays on the marketing theme and exposes no application theme control", () => {
    const { container } = renderPublicRoute("/");

    act(() => {
      useSettingsStore.setState({
        settings: { ...DEFAULT_SETTINGS, theme: "light" },
      });
    });

    expect(
      screen.queryByRole("button", { name: /Switch to (light|dark) theme/i }),
    ).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute("data-theme", "light");
    for (const logo of container.querySelectorAll(".public-brand-mark img, .public-footer-logo img")) {
      expect(logo).toHaveAttribute(
        "src",
        "/eyertype-assets/illustrations/darkthemelogo.png",
      );
    }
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
      "Structured Lessons",
      "Live Progress",
    ]) {
      expect(screen.queryByText(removed)).not.toBeInTheDocument();
    }
  });

  it("replaces the old promotional sections with practice detail", () => {
    const { container } = renderPublicRoute("/");

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /One loop, repeated until typing feels automatic/i,
      }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll(".public-loop-list > li")).toHaveLength(3);
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /A session for the way you want to practise/i,
      }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll(".public-mode-list > div")).toHaveLength(4);
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /Numbers that describe the run you just finished/i,
      }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll(".public-metric-row > li")).toHaveLength(4);

    for (const removed of [
      "Practice with Purpose",
      "A Simple Path Forward",
      "Everything You Need to Become a Better Typist",
      "Ready to Take Your Typing Skills Further?",
    ]) {
      expect(screen.queryByRole("heading", { name: removed })).not.toBeInTheDocument();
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
  it("keeps the brand story and focus areas", () => {
    const { container } = renderPublicRoute("/about");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /About EyerType/i,
    );
    expect(container.querySelector(".public-about-page")).toBeInTheDocument();
    expect(container.querySelector(".pub-glass")).not.toBeInTheDocument();
    expect(container.querySelector(".public-about-statement")).toBeInTheDocument();
    expect(container.querySelector(".public-about-mission")).toBeInTheDocument();
    expect(screen.getByText(/created by eyeclal/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "About EyerCall" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Meet EyerType" })).toBeInTheDocument();
    expect(
      screen.getByText("Company / Technology Platform"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Typing Practice Web Application"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Making Digital Skills Better" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".public-art-frame")).not.toBeInTheDocument();
    expect(container.querySelector(".public-about-art")).not.toBeInTheDocument();
    expect(container.querySelector("[data-about-logo]")).not.toBeInTheDocument();
    for (const focus of ["Speed", "Accuracy", "Learning"]) {
      expect(screen.getAllByText(focus).length).toBeGreaterThan(0);
    }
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
