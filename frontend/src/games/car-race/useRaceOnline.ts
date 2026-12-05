/**
 * Whether the race server is reachable.
 *
 * The socket is a singleton for the whole app, so the garage and the race
 * screen share one connection: whichever asks first opens it.
 */

import { useEffect, useMemo, useState } from "react";
import { getRaceSocket } from "../../lib/raceSocket";

export function useRaceOnline(): boolean {
  const socket = useMemo(() => getRaceSocket(), []);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    const off = socket.onStatus((status) => setOnline(status === "connected"));
    socket.connect();
    return off;
  }, [socket]);

  return online;
}

export default useRaceOnline;
