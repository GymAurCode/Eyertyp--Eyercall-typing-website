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
import PublicThemeToggle from "../PublicThemeToggle";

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
    expect(publicNav).toHaveClass("pub-glass");
    expect(publicNav.querySelector(".public-brand-mark img")).toHaveAttribute(
      "src",
      "/eyertype-assets/illustrations/darkthemelogo.png",
    );
    expect(within(publicNav).getByRole("link", { name: "Home" })).toHaveClass(
      "pub-glass",
    );
    expect(container.querySelector(".public-footer")).toHaveClass("pub-glass");
    expect(
      container.querySelector(".public-footer-logo img"),
    ).toHaveAttribute("src", "/eyertype-assets/illustrations/darkthemelogo.png");
    const footerNav = screen.getByRole("navigation", {
      name: "Footer quick links",
    });
    expect(within(footerNav).getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(footerNav).getByRole("link", { name: "About" })).toHaveAttribute(
      "href",
      "/about",
    );
    expect(within(footerNav).getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(container.querySelector(".public-footer")).toHaveTextContent(
      "© 2026 EyerType. All rights reserved.",
    );
    expect(
      container.querySelector(".public-main-content")?.lastElementChild,
    ).toHaveClass("public-footer");
    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "eyercall@gmail.com" })).toHaveAttribute(
      "href",
      "mailto:eyercall@gmail.com",
    );
    expect(footer.getByRole("link", { name: "eyercall.com" })).toHaveAttribute(
      "href",
      "https://eyercall.com",
    );
    expect(
      footer.getByRole("link", { name: "EyerCall" }),
    ).toHaveAttribute("href", "https://eyercall.com");
  });

  it("persists a theme change through the shared settings store", () => {
    render(<PublicThemeToggle />);

    const toggle = screen.getByRole("button", {
      name: "Switch to light theme",
    });
    fireEvent.click(toggle);

    expect(useSettingsStore.getState().settings.theme).toBe("light");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem("typeforge.settings")).toContain('"theme":"light"');
  });
});

describe("Home", () => {
  it("draws the journey line when the section enters the viewport", () => {
    let onIntersection: IntersectionObserverCallback | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          onIntersection = callback;
        }
        observe() {}
        disconnect() {}
      },
    );

    const { container } = renderPublicRoute("/");
    const journey = container.querySelector(".public-journey");
    expect(journey).not.toHaveClass("is-visible");

    act(() => {
      onIntersection?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

    expect(journey).toHaveClass("is-visible");
  });

  it("keeps the hero open and retains the glass product cards", () => {
    const { container } = renderPublicRoute("/");

    const keyboard = screen.getByAltText(/mechanical keyboard/i);
    expect(keyboard).toHaveAttribute(
      "src",
      "/eyertype-assets/illustrations/mechanical-keyboard.png",
    );
    expect(container.querySelector(".public-hero-animation")).toBeInTheDocument();
    expect(container.querySelector(".public-hero")).not.toHaveClass("pub-glass");
    expect(container.querySelector(".public-hero-art .pub-glass")).not.toBeInTheDocument();
    expect(container.querySelector(".public-hero-actions .pub-button")).toHaveClass(
      "pub-glass",
    );
    expect(container.querySelector(".public-keyboard-frame")).not.toBeInTheDocument();
    const products = container.querySelectorAll(".public-products > .public-product");
    expect(products).toHaveLength(2);
    expect(products[0].tagName).toBe("A");
    expect(products[1].tagName).toBe("BUTTON");
    expect(products[0]).toHaveClass(
      "pub-glass",
      "pub-glass--interactive",
    );
    expect(screen.getByRole("link", { name: "EyerType" }))
      .toHaveAttribute("href", "/dashboard");
    expect(screen.getByText(/timed writing drills/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Start typing/i })).toHaveAttribute(
      "href",
      "/test",
    );
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Everything You Need to Become a Better Typist",
      }),
    ).toBeInTheDocument();
    for (const benefit of [
      "Learn Typing",
      "Improve Typing Accuracy",
      "Increase Typing Speed",
      "Track Your Progress",
    ]) {
      expect(screen.getByRole("heading", { level: 3, name: benefit })).toBeInTheDocument();
    }
    for (const step of [
      "Start Practicing",
      "Improve Accuracy",
      "Build Speed",
      "Become a Confident Typist",
    ]) {
      expect(screen.getByRole("heading", { level: 3, name: step })).toBeInTheDocument();
    }
    expect(container.querySelectorAll(".public-journey-checkpoint")).toHaveLength(4);
    expect(container.querySelectorAll(".public-benefit-card.pub-glass")).toHaveLength(0);
    expect(container.querySelectorAll(".public-journey-step.pub-glass")).toHaveLength(0);
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Ready to Take Your Typing Skills Further?",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Start practicing/i })).toHaveAttribute(
      "href",
      "/test",
    );
  });

  it("shows a timed coming-soon island instead of opening a modal", () => {
    renderPublicRoute("/");

    fireEvent.click(
      screen.getByRole("button", { name: "IELTS Practice" }),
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
    expect(container.querySelector(".public-about")).toHaveClass("pub-glass");
    expect(container.querySelector(".public-mission")).toHaveClass("pub-glass");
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
    expect(
      container.querySelector(".public-about-art > .public-main-logo"),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-about-logo="3d"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".public-main-logo img"),
    ).not.toBeInTheDocument();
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
