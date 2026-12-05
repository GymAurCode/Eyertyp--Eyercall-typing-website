import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applyStoredTheme } from "./themes";

/* Paint the saved palette before the first paint, then let the settings store
   reconcile with the account. */
applyStoredTheme();

/* Order matters: Tailwind preflight + legacy class rules first, then the
   design system on top of it. */
import "./index.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/layout.css";
/* After `layout.css`, because the rails build on `.app-main`'s box model and
   the band on the shell's flex column. */
import "./styles/ads.css";
import "./styles/study.css";
import "./styles/ad-interstitial.css";
import "./styles/compat.css";
import "./styles/test.css";
import "./styles/learning.css";
import "./styles/leaderboard.css";
import "./styles/multiplayer.css";
/* New Liquid Glass design system - loads last to override */
import "./styles/liquid-glass.css";
/* Public marketing pages (Home / About / Contact) */
import "./styles/public.css";
/* Global monochrome finish for app routes; public glass is owned by public.css. */
import "./styles/monochrome.css";
import "./styles/performance.css";
/* Palette layer: must load after the legacy monochrome finish. */
import "./styles/themes.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
