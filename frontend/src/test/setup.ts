import "@testing-library/jest-dom";

// jsdom has no matchMedia / fullscreen / audio; polyfill what we need.
if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  });
}

// jsdom ships no 2D canvas. `lottie-web` probes for one while its module is
// evaluated, so importing any page that uses Lottie throws before a test can
// run. A tiny recording-free stub is enough: the SVG renderer never draws to it.
if (typeof HTMLCanvasElement !== "undefined") {
  const proto = HTMLCanvasElement.prototype as any;
  const originalGetContext = proto.getContext;
  proto.getContext = function (type: string, ...args: unknown[]) {
    if (type !== "2d") {
      return originalGetContext ? originalGetContext.call(this, type, ...args) : null;
    }
    return {
      canvas: this,
      fillStyle: "#000000",
      strokeStyle: "#000000",
      globalAlpha: 1,
      fillRect() {},
      clearRect() {},
      beginPath() {},
      closePath() {},
      arc() {},
      fill() {},
      stroke() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      moveTo() {},
      lineTo() {},
      bezierCurveTo() {},
      quadraticCurveTo() {},
      measureText: () => ({ width: 0 }),
    };
  };
}

// performance.now exists in modern jsdom, but guard anyway.
if (!window.performance.now) {
  window.performance.now = () => Date.now();
}

// Recharts needs ResizeObserver in tests.
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom does not implement media playback, and logs a "Not implemented" error
// for every call. Stub it so the typing-click sound cannot pollute test output.
if (typeof window.HTMLMediaElement !== "undefined") {
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
  window.HTMLMediaElement.prototype.load = () => {};
}
