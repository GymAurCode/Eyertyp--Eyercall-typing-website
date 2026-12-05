/**
 * Turning whatever was pasted into a room code.
 *
 * People paste invite links rather than typing codes, and a link has to reduce
 * to the code in it — including when the code is not the last thing in the
 * URL.
 */

import { describe, expect, it } from "vitest";
import { normaliseRoomCode } from "../roomCode";

describe("normaliseRoomCode", () => {
  it("keeps a plain code", () => {
    expect(normaliseRoomCode("ABC123")).toBe("ABC123");
  });

  it("upper-cases it", () => {
    expect(normaliseRoomCode("abc123")).toBe("ABC123");
  });

  it("trims the whitespace people paste with it", () => {
    expect(normaliseRoomCode("  ABC123  ")).toBe("ABC123");
  });

  it("reads the code out of a query string", () => {
    expect(normaliseRoomCode("/games/car-race/race?mode=friends&room=ABC123")).toBe(
      "ABC123",
    );
  });

  it("reads the code out of the last segment of a path", () => {
    expect(normaliseRoomCode("/games/car-race/ABC123")).toBe("ABC123");
  });

  it("does not mistake the path for the code", () => {
    /*
     * The trap: taking the last segment of `/games/car-race?room=ABC123`
     * gives "car-race?room=ABC123", and stripping the punctuation off *that*
     * yields "CARRAC" — the first six letters of the path, not the code.
     */
    expect(normaliseRoomCode("/games/car-race?room=ABC123")).toBe("ABC123");
  });

  it("ignores anything after the code in a query string", () => {
    expect(normaliseRoomCode("?room=ABC123&mode=friends")).toBe("ABC123");
  });

  it("never returns more than six characters", () => {
    expect(normaliseRoomCode("ABCDEFGH")).toHaveLength(6);
  });
});
