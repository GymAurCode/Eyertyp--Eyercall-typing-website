/**
 * The grid of cars.
 *
 * One component serves the garage and the shop, because a car looks the same
 * in both — what changes is what the tile *offers*. A tile is one of four
 * things:
 *
 *   - **equipped** — the car the player is driving now;
 *   - **owned** — theirs, and they can drive it;
 *   - **locked** — earned by racing, with the requirement spelled out;
 *   - **available** — a premium car they can buy, with the price.
 *
 * The tile is a card rather than a button, because the premium cars carry a
 * *Buy* button of their own and a button inside a button is not a thing.
 */

import { Check, Lock, ShoppingCart } from "lucide-react";
import { CarImage } from "./CarImage";
import type { CarSkin } from "./carSkins";

export type CarTileState = "equipped" | "owned" | "locked" | "available";

export interface CarGridProps {
  cars: CarSkin[];
  /** The car the player is driving. */
  equippedId: string;
  /** The cars the player owns. */
  ownedIds: string[];
  /** The shop's balance, for the price of a premium car. */
  credits: number;
  /** The requirement for a locked car, or null when it is not locked. */
  requirementOf: (skin: CarSkin) => string | null;
  onEquip: (id: string) => void;
  onBuy: (id: string) => void;
  /** Shown when the grid has nothing in it. */
  emptyLabel?: string;
}

export function CarGrid({
  cars,
  equippedId,
  ownedIds,
  credits,
  requirementOf,
  onEquip,
  onBuy,
  emptyLabel,
}: CarGridProps) {
  if (cars.length === 0) {
    return (
      <p className="crk-grid-empty">
        {emptyLabel ?? "No cars here yet."}
      </p>
    );
  }

  return (
    <div className="crk-car-grid">
      {cars.map((skin) => {
        const owned = ownedIds.includes(skin.id);
        const equipped = equippedId === skin.id;
        const requirement = requirementOf(skin);

        const state: CarTileState = equipped
          ? "equipped"
          : owned
            ? "owned"
            : requirement
              ? "locked"
              : "available";

        const affordable = credits >= skin.price;

        return (
          <div
            key={skin.id}
            className="crk-car-tile"
            data-state={state}
            data-tier={skin.tier}
            style={{ "--crk-car-accent": skin.accent } as React.CSSProperties}
          >
            <div className="crk-car-tile-art">
              <CarImage
                skin={skin}
                size={96}
                premium={skin.tier === "premium"}
                title={skin.name}
              />
              {state === "equipped" && (
                <span className="crk-car-badge" data-kind="equipped">
                  <Check size={11} aria-hidden="true" />
                  Equipped
                </span>
              )}
              {state === "locked" && (
                <span className="crk-car-badge" data-kind="locked">
                  <Lock size={11} aria-hidden="true" />
                  Locked
                </span>
              )}
            </div>

            <span className="crk-car-tile-name">{skin.name}</span>

            {state === "locked" && (
              <span className="crk-car-tile-req">{requirement}</span>
            )}

            {state === "available" && (
              <>
                <span className="crk-car-tile-price">
                  {skin.price.toLocaleString()} credits
                </span>
                <button
                  type="button"
                  className="crk-car-buy"
                  disabled={!affordable}
                  onClick={() => onBuy(skin.id)}
                  title={
                    affordable
                      ? `Buy the ${skin.name}`
                      : `You need ${skin.price - credits} more credits`
                  }
                >
                  <ShoppingCart size={12} aria-hidden="true" />
                  {affordable ? "Buy" : `Need ${skin.price - credits} more`}
                </button>
              </>
            )}

            {state === "owned" && (
              <button
                type="button"
                className="crk-car-equip"
                onClick={() => onEquip(skin.id)}
              >
                Equip
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default CarGrid;
