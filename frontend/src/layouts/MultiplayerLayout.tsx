import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import { useMultiplayerStore } from "../stores/multiplayerStore";
import "../components/multiplayer/multiplayer.css";

/**
 * Owns the multiplayer socket for the whole section.
 *
 * The lobby and a room are separate routes, but moving between them must not
 * disconnect. Doing that used to tear down the room state on the way to
 * `/multiplayer/room/:id`, so a freshly created room immediately looked empty
 * and the invite join was dropped before the socket finished reconnecting.
 * A shared layout keeps one connection from lobby to race to results.
 */
export default function MultiplayerLayout() {
  const user = useAuthStore((s) => s.user);
  const connect = useMultiplayerStore((s) => s.connect);
  const disconnect = useMultiplayerStore((s) => s.disconnect);
  const setNickname = useMultiplayerStore((s) => s.setNickname);
  const avatarUrl = useMultiplayerStore((s) => s.avatarUrl);
  const userId = useMultiplayerStore((s) => s.userId);

  useEffect(() => {
    connect();
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  // Signed-in players get their account name and avatar by default; everyone
  // else picks a nickname, which is why guests are supported at all.
  useEffect(() => {
    if (user && user.username !== useMultiplayerStore.getState().nickname) {
      setNickname(user.username, {
        avatarUrl: user.avatar_url,
        userId: user.id,
        isGuest: false,
      });
    }
    if (!user && userId !== null) {
      // Signed out mid-session: keep the nickname, drop the account link.
      setNickname(useMultiplayerStore.getState().nickname || "Racer", {
        avatarUrl: avatarUrl ?? null,
        userId: null,
        isGuest: true,
      });
    }
  }, [user, setNickname, avatarUrl, userId]);

  return <Outlet />;
}
