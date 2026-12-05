import { useEffect, useState } from "react";
import { isThemeKey, THEMES } from "../themes";

interface ThemeLogoProps {
  alt?: string;
  className?: string;
  /**
   * Pin the artwork instead of following the application theme.
   * `dark` is the white-mark asset for dark backgrounds; `light` is the
   * dark-mark asset for light backgrounds.
   */
  variant?: "auto" | "light" | "dark";
}

const LIGHT_LOGO = "/eyertype-assets/illustrations/eyertype-main-logo.png";
const DARK_LOGO = "/eyertype-assets/illustrations/darkthemelogo.png";

function resolveLogo(variant: "auto" | "light" | "dark"): string {
  if (variant === "light") return LIGHT_LOGO;
  if (variant === "dark") return DARK_LOGO;

  const theme = document.documentElement.getAttribute("data-theme");
  // The light artwork has the dark E and teal keys that read on Arctic,
  // Lavender, Sakura and the classic light palette. Dark palettes keep the
  // white-E artwork so the mark stays visible against near-black surfaces.
  return theme && isThemeKey(theme) && THEMES[theme].isLight
    ? LIGHT_LOGO
    : DARK_LOGO;
}

export default function ThemeLogo({
  alt = "",
  className,
  variant = "auto",
}: ThemeLogoProps) {
  const [src, setSrc] = useState(() => resolveLogo(variant));

  useEffect(() => {
    const updateLogo = () => setSrc(resolveLogo(variant));

    updateLogo();

    // Marketing pages pin their artwork, so they deliberately do not observe
    // the app-wide theme attribute.
    if (variant !== "auto") return;

    const observer = new MutationObserver(updateLogo);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [variant]);

  return <img src={src} alt={alt} className={className} />;
}