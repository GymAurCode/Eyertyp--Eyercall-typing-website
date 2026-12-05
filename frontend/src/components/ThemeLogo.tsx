import { useEffect, useState } from "react";
import { isThemeKey, THEMES } from "../themes";

interface ThemeLogoProps {
  alt?: string;
  className?: string;
}

const LIGHT_LOGO = "/eyertype-assets/illustrations/eyertype-main-logo.png";
const DARK_LOGO = "/eyertype-assets/illustrations/darkthemelogo.png";

function getThemeLogo(): string {
  const theme = document.documentElement.getAttribute("data-theme");
  // The light artwork has the dark E and teal keys that read on Arctic,
  // Lavender, Sakura and the classic light palette. Dark palettes keep the
  // white-E artwork so the mark stays visible against near-black glass.
  return theme && isThemeKey(theme) && THEMES[theme].isLight
    ? LIGHT_LOGO
    : DARK_LOGO;
}

export default function ThemeLogo({ alt = "", className }: ThemeLogoProps) {
  const [src, setSrc] = useState(getThemeLogo);

  useEffect(() => {
    const updateLogo = () => setSrc(getThemeLogo());
    const observer = new MutationObserver(updateLogo);

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    updateLogo();
    return () => observer.disconnect();
  }, []);

  return <img src={src} alt={alt} className={className} />;
}
