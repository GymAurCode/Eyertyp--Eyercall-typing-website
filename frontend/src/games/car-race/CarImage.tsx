/**
 * The car image.
 *
 * ## The artwork
 *
 * The cars are photographs of real cars seen from directly above, with the
 * front of the car at the top of the frame and a transparent background. The
 * image is used exactly as it is — no recolouring, no overlays that change the
 * car — and the only thing the renderer does is turn it to face the direction
 * of travel.
 *
 * ## The premium treatment
 *
 * A premium car gets three things and nothing else:
 *
 *   - a glow in the car's own colour,
 *   - a specular sweep that travels across the bodywork,
 *   - a coloured rim, which the tiles draw around the card.
 *
 * The sweep is masked with the car's own silhouette, so it lights the paint
 * and not the space around it. The artwork itself is untouched — the shine is
 * a separate layer above it.
 */

import { memo } from "react";
import { getSkin, type CarSkin } from "./carSkins";

export interface CarImageProps {
  skin?: CarSkin | string | null;
  /**
   * The length of the car, in pixels.
   *
   * "Length" is the car's longest side, so the same number reads the same way
   * whichever way the car is pointing.
   */
  size?: number;
  /** Which way the car faces. "up" is the photograph's own direction. */
  heading?: "up" | "right" | "left";
  /** Draws the premium treatment. */
  premium?: boolean;
  className?: string;
  /** Accessible name. Falls back to the car's own name. */
  title?: string;
}

function CarImageBase({
  skin: skinProp,
  size = 72,
  heading = "up",
  premium = false,
  className,
  title,
}: CarImageProps) {
  const skin = typeof skinProp === "string" || !skinProp
    ? getSkin(skinProp)
    : skinProp;

  /*
   * The files are named `car (1).png`, so the path has to be encoded before it
   * goes into a URL — a raw space is a syntax error there.
   */
  const src = encodeURI(skin.image);

  /*
   * The aspect ratio of the *rendered* box.
   *
   * The photograph is taller than it is wide, and the box has to have the same
   * shape as the picture inside it — which changes when the car is turned to
   * face the direction of travel, because the box turns with it.
   */
  const ratio = skin.width / skin.height;

  return (
    <span
      className={`crk-car${className ? ` ${className}` : ""}`}
      data-heading={heading}
      data-tier={skin.tier}
      data-premium={premium ? "true" : undefined}
      style={
        {
          "--crk-car-len": `${size}px`,
          "--crk-car-ar": ratio,
          "--crk-car-accent": skin.accent,
        } as React.CSSProperties
      }
      role="img"
      aria-label={title ?? skin.name}
    >
      <img
        className="crk-car-img"
        src={src}
        alt=""
        draggable={false}
        width={skin.width}
        height={skin.height}
        loading="lazy"
        decoding="async"
      />

      {premium && (
        <span
          className="crk-car-shine"
          aria-hidden="true"
          style={
            {
              WebkitMaskImage: `url("${src}")`,
              maskImage: `url("${src}")`,
            } as React.CSSProperties
          }
        />
      )}
    </span>
  );
}

export const CarImage = memo(CarImageBase);
export default CarImage;
