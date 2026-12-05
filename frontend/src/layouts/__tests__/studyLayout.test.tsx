import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import AdLayout from "../../components/ads/AdLayout";
import TestPageFooter from "../../components/TestPageFooter";
import StudyLayout from "../StudyLayout";
import { isStudyRoute } from "../../config/studyRoutes";
import studyCss from "../../styles/study.css?raw";

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AdLayout>
        <StudyLayout>
          <h1>Study content</h1>
        </StudyLayout>
      </AdLayout>
    </MemoryRouter>,
  );
}

describe("study route ownership", () => {
  it("claims Learn, its sub-routes and the typing test", () => {
    expect(isStudyRoute("/learn")).toBe(true);
    expect(isStudyRoute("/learn/")).toBe(true);
    expect(isStudyRoute("/learn/urdu")).toBe(true);
    expect(isStudyRoute("/test")).toBe(true);
    expect(isStudyRoute("/test/")).toBe(true);
    expect(isStudyRoute("/dashboard")).toBe(false);
    expect(isStudyRoute("/games")).toBe(false);
  });

  it.each(["/learn", "/learn/urdu", "/test"])(
    "renders one side frame and one bottom unit for %s",
    (path) => {
      const { container } = renderRoute(path);

      expect(container.querySelectorAll(".study-ad-rail")).toHaveLength(2);
      expect(container.querySelectorAll(".study-ad-rail .ad-slot--sidebar")).toHaveLength(2);
      expect(container.querySelectorAll(".study-bottom-ad")).toHaveLength(1);
      expect(container.querySelectorAll(".study-bottom-ad .ad-slot--banner")).toHaveLength(1);
      expect(screen.getAllByText("ADVERTISEMENT")).toHaveLength(3);
      expect(screen.getAllByText("Reserved ad space")).toHaveLength(3);
    },
  );

  it("does not mount the global rails a second time", () => {
    const { container } = renderRoute("/learn");
    const rails = Array.from(container.querySelectorAll(".ad-rail"));
    const bands = Array.from(container.querySelectorAll(".ad-band"));

    expect(rails).toHaveLength(2);
    expect(rails.every((rail) => rail.classList.contains("study-ad-rail"))).toBe(true);
    expect(bands).toHaveLength(1);
    expect(bands[0]).toHaveClass("study-bottom-ad");
    expect(container.querySelector(".app-main")).not.toHaveAttribute("data-ads");
  });
});

describe("study frame styles", () => {
  it("uses the Games geometry and hides only the side units on phones", () => {
    expect(studyCss).toMatch(/--study-rail-width:\s*clamp\(112px, 11vw, 200px\)/);
    expect(studyCss).toMatch(/--study-rail-gap:\s*clamp\(16px, 2vw, 32px\)/);
    expect(studyCss).toMatch(/grid-template-columns:\s*var\(--study-rail-width\) minmax\(0, 1fr\) var\(--study-rail-width\)/);
    expect(studyCss).toMatch(/@media \(max-width: 767px\)\s*\{[^}]*\.study-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
    expect(studyCss).toMatch(/@media \(max-width: 767px\)[\s\S]*\.study-ad-rail\.ad-rail\s*\{[^}]*display:\s*none/);
    expect(studyCss).toMatch(/\.study-bottom-ad\.ad-band\s*\{[^}]*display:\s*flex/s);
    expect(studyCss).not.toMatch(/position:\s*fixed/);
  });
});

describe("test footer", () => {
  it("shows only the copyright and production credit", () => {
    const { container } = render(<TestPageFooter />);
    const year = new Date().getFullYear();

    expect(container.querySelector("footer")).toHaveTextContent(
      `© ${year} EyerType. All rights reserved.`
    );
    expect(container.querySelector("footer")).toHaveTextContent("Powered by Uxhan Forge");
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.querySelector("footer")?.children).toHaveLength(2);
  });
});
