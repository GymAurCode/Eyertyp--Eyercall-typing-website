import { useEffect } from "react";

/**
 * Paints the reference's cursor-following highlight on the glass card under the
 * pointer by writing `--mx` / `--my` as percentages. The stylesheet consumes
 * those variables in the glass highlight.
 *
 * This is deliberately delegated (one listener for the document) and throttled
 * to one write per animation frame: pointermove can fire far more often than the
 * browser paints, and writing CSS variables is a style invalidation on every
 * card below the pointer. Nothing is scheduled at all when the user prefers
 * reduced motion, and touch pointers are ignored — there is no cursor to follow.
 */
export function useGlassReflection(): void {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let activeCard: HTMLElement | null = null;
    let pendingCard: HTMLElement | null = null;
    let pointerX = 0;
    let pointerY = 0;
    let frame = 0;

    const clearReflection = (card: HTMLElement | null) => {
      card?.style.removeProperty("--mx");
      card?.style.removeProperty("--my");
    };

    const cancelFrame = () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const updateReflection = () => {
      frame = 0;
      if (!pendingCard) return;

      const bounds = pendingCard.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return;

      pendingCard.style.setProperty(
        "--mx",
        `${((pointerX - bounds.left) / bounds.width) * 100}%`,
      );
      pendingCard.style.setProperty(
        "--my",
        `${((pointerY - bounds.top) / bounds.height) * 100}%`,
      );
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      const card =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(".app-shell .glass")
          : null;

      if (activeCard !== card) {
        clearReflection(activeCard);
        activeCard = card;
      }

      pendingCard = card;
      if (!card) {
        cancelFrame();
        return;
      }

      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(updateReflection);
    };

    const onPointerOut = (event: PointerEvent) => {
      const card =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(".app-shell .glass")
          : null;
      const nextCard =
        event.relatedTarget instanceof Element
          ? event.relatedTarget.closest<HTMLElement>(".app-shell .glass")
          : null;

      if (!card || card !== activeCard || nextCard === card) return;

      clearReflection(card);
      activeCard = null;
      pendingCard = null;
      cancelFrame();
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerout", onPointerOut);

    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      cancelFrame();
      clearReflection(activeCard);
    };
  }, []);
}
