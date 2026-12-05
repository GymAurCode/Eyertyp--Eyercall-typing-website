import React, { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { GlassCard } from "../../components/liquid-glass/GlassCard";

GlobalWorkerOptions.workerSrc = `/node_modules/pdfjs-dist/build/pdf.worker.min.js`;

export interface PDFViewerProps {
  /** PDF file URL or blob */
  src: string;
  /** Scale of the PDF (1 = native size) */
  scale?: number;
  /** Page number to start from (1-indexed) */
  startPage?: number;
  /** Show error if PDF fails to load */
  fallback?: ReactNode;
  /** Additional class names */
  className?: string;
  /** Style overrides */
  style?: React.CSSProperties;
}

export function PDFViewer({
  src,
  scale = 1.5,
  startPage = 1,
  fallback,
  className,
  style,
}: PDFViewerProps) {
  const [pages, setPages] = useState<Array<{ pageNumber: number; svg: ReactNode }>>([]);
  const [currentPage, setCurrentPage] = useState(startPage);
  const [isLoading, setIsLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    const loadPDF = async () => {
      setIsLoading(true);

      try {
        const loadingTask = getDocument(src as any);
        const pdf: any = await loadingPromise(loadingTask);

        const totalPages = pdf.numPages;
        const renderedPages: Array<{ pageNumber: number; svg: ReactNode }> = [];

        for (let i = startPage - 1; i < totalPages; i++) {
          const page = await pdf.getPage(i + 1);
          const viewport = page.getViewport(scale);
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;

          const renderContext = {
            canvasContext: canvas.getContext("2d")!,
            viewport,
            transform: [],
            transformMatrix: null,
          };

          const renderTask = page.render(renderContext);
          await renderPromise(renderTask);

          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("width", String(viewport.width));
          svg.setAttribute("height", String(viewport.height));
          svg.setAttribute("viewBox", `0 0 ${viewport.width} ${viewport.height}`);
          svg.style.width = "100%";
          svg.style.height = "100%";

          const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
          svg.appendChild(defs);

          const image = document.createElementNS("http://www.w3.org/2000/svg", "image");
          image.setAttribute("x", "0");
          image.setAttribute("y", "0");
          image.setAttribute("width", String(viewport.width));
          image.setAttribute("height", String(viewport.height));
          image.setAttribute("href", canvas.toDataURL());

          svg.appendChild(image);
          renderedPages.push({ pageNumber: i + 1, svg: svg as any });
        }

        if (!cancelled) {
          setPages(renderedPages);
          setCurrentPage(startPage);
        }
      } catch (error) {
        console.error("PDF loading error:", error);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    loadPDF();

    return () => {
      cancelled = true;
    };
  }, [src, scale, startPage]);

  const nextPage = () => {
    if (currentPage < pages.length) {
      setCurrentPage(currentPage + 1);
    }
  };

  const prevPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  if (isLoading) {
    return (
      <div
        ref={containerRef}
        style={{
          display: "inline-block",
          verticalAlign: "middle",
          ...style,
        }}
        className={className}
      >
        <span className="glass" style={{ padding: "20px", textAlign: "center" }}>
          Loading PDF…
        </span>
      </div>
    );
  }

  const currentPageData = pages.find((p) => p.pageNumber === currentPage);

  if (!currentPageData) {
    return fallback ? (
      <div
        ref={containerRef}
        style={{
          display: "inline-block",
          verticalAlign: "middle",
          ...style,
        }}
        className={className}
      >
        {fallback}
      </div>
    ) : (
      <div
        ref={containerRef}
        style={{
          display: "inline-block",
          verticalAlign: "middle",
          ...style,
        }}
        className={className}
      >
        <span className="glass" style={{ padding: "20px", textAlign: "center" }}>
          No pages available
        </span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        display: "inline-block",
        verticalAlign: "middle",
        ...style,
      }}
      className={className}
    >
      <GlassCard className="p-4">
        {currentPageData.svg}
        <div className="flex justify-between mt-3 text-sm text-[var(--ink2)]">
          <span>Page {currentPageData.pageNumber}</span>
          <div className="flex gap-2">
            <button
              className="glass glass-hover px-3 py-1 text-[var(--ink)]"
              onClick={prevPage}
              disabled={currentPage <= 1}
            >
              Prev
            </button>
            <button
              className="glass glass-hover px-3 py-1 text-[var(--ink)]"
              onClick={nextPage}
            >
              Next
            </button>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}

function loadingPromise(task: any) {
  return new Promise((resolve, reject) => {
    task.on("loaded", (e: any) => resolve(e.target));
    task.on("error", (e: any) => reject(e.target));
  });
}

function renderPromise(task: any) {
  return new Promise((resolve, reject) => {
    task.on("draw", resolve);
    task.on("error", reject);
  });
}