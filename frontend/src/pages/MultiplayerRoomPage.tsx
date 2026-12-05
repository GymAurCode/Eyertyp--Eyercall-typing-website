import MultiplayerRoom from "../components/multiplayer/MultiplayerRoom";

/**
 * `/multiplayer/room/:roomId` — the room lobby, race and results.
 *
 * The socket is owned by MultiplayerLayout, which stays mounted when the
 * player moves between the lobby and a room. That keeps the room state alive
 * during the route change instead of disconnecting and losing it.
 */
export default function MultiplayerRoomPage() {
  return <MultiplayerRoom />;
}
