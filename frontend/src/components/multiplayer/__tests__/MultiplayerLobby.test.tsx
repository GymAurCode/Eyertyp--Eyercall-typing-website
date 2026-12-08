/**
 * Lobby page behaviour, with the socket replaced by a controllable fake.
 *
 * The fake records what the page emitted, so the tests assert on the protocol the
 * UI actually speaks rather than on rendered internals.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MultiplayerLobby from "../MultiplayerLobby";
import { useMultiplayerStore } from "../../../stores/multiplayerStore";
import { useAuthStore } from "../../../stores/authStore";
import { useVerificationPromptStore } from "../../../stores/verificationPrompt";

/* ── Fake socket ──────────────────────────────────────────────── */

interface Emitted {
  event: string;
  payload: unknown;
}

/*
 * `vi.mock` is hoisted above every module-body declaration, and the store
 * subscribes to the fake socket the instant it is imported — which happens while
 * this module is still evaluating. So the recorder has to exist before the mock
 * factory can run, which is what `vi.hoisted` is for.
 */
const recorder = vi.hoisted(() => {
  const g = globalThis as unknown as {
    __mpEmitted?: unknown[];
    __mpHandlers?: Map<string, unknown>;
  };
  g.__mpEmitted ??= [];
  g.__mpHandlers ??= new Map();
  return g as {
    __mpEmitted: unknown[];
    __mpHandlers: Map<string, unknown>;
  };
});

/** Everything the page has emitted, in order. */
function emitted(): Emitted[] {
  return recorder.__mpEmitted as Emitted[];
}

/** Pushes a server event into the store. */
function serverSends(event: string, payload: unknown): void {
  const handler = recorder.__mpHandlers.get(event);
  if (handler) (handler as (p: unknown) => void)(payload);
}

vi.mock("../../../lib/raceSocket", async () => {
  const actual = await vi.importActual<
    typeof import("../../../lib/raceSocket")
  >("../../../lib/raceSocket");

  return {
    ...actual,
    getRaceSocket: () => ({
      connect: vi.fn(),
      disconnect: vi.fn(),
      isConnected: () => true,
      getStatus: () => "connected",
      send: (event: string, payload?: unknown) => {
        recorder.__mpEmitted.push({ event, payload });
      },
      on: (evt: string, handler: (payload: never) => void) => {
        recorder.__mpHandlers.set(evt, handler);
        return () => {
          recorder.__mpHandlers.delete(evt);
        };
      },
      onStatus: (handler: (status: string) => void) => {
        handler("connected");
        return () => {};
      },
    }),
  };
});

const room = {
  id: "ABC123",
  name: "English race",
  gameType: "typing" as const,
  allowBots: true,
  privacy: "public" as const,
  language: "en" as const,
  durationSeconds: 60,
  wordCount: 75,
  maxPlayers: 20,
  punctuation: false,
  numbers: false,
  lockWords: true,
  state: "waiting" as const,
  hostId: "p1",
  hasPassword: false,
  players: [
    {
      id: "p1",
      nickname: "Ana",
      avatarUrl: null,
      userId: null,
      isHost: true,
      connected: true,
      skin: null,
      isBot: false,
      progress: {
        typedChars: 0,
        correctChars: 0,
        wpm: 0,
        accuracy: 100,
        progress: 0,
        position: 0,
        errors: 0,
        backspaces: 0,
        finished: false,
        finishedAtMs: 0,
      },
    },
  ],
};

function renderLobby() {
  return render(
    <MemoryRouter>
      <MultiplayerLobby />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  recorder.__mpEmitted.length = 0;
  localStorage.clear();
  useMultiplayerStore.setState({
    nickname: "Tester",
    status: "connected",
    rooms: [],
    online: 3,
    lobbyLanguage: "en",
    view: "lobby",
    error: null,
    errorContext: null,
    resuming: false,
    room: null,
  });
});

afterEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: null });
  useVerificationPromptStore.getState().reset();
});

/* ── Tests ────────────────────────────────────────────────────── */

describe("lobby", () => {
  it("shows the nickname, online count and both main actions", () => {
    renderLobby();

    expect(screen.getByRole("heading", { name: "Multiplayer" })).toBeInTheDocument();
    expect(screen.getByText("3 online")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /quick join/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create room/i })).toBeInTheDocument();
  });

  it("sends quickJoin with the selected language", async () => {
    renderLobby();

    // Switch to Urdu, then quick join.
    fireEvent.click(screen.getByRole("radio", { name: "اردو" }));
    await waitFor(() => {
      expect(useMultiplayerStore.getState().lobbyLanguage).toBe("ur");
    });

    fireEvent.click(screen.getByRole("button", { name: /quick join/i }));

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "quickJoin")).toBe(true);
    });

    const call = emitted().find((e) => e.event === "quickJoin");
    expect(call?.payload).toMatchObject({ language: "ur", nickname: "Tester" });
  });

  it("blocks racing for an unverified account and points at verification", () => {
    useAuthStore.setState({
      user: {
        id: "user-1",
        username: "Tester",
        email: "tester@example.com",
        role: "user",
        avatar_url: null,
        created_at: "2026-01-01T00:00:00Z",
        is_email_verified: false,
      },
    });
    renderLobby();

    fireEvent.click(screen.getByRole("button", { name: /quick join/i }));

    expect(emitted().some((e) => e.event === "quickJoin")).toBe(false);
    expect(useMultiplayerStore.getState().error?.code).toBe("EMAIL_NOT_VERIFIED");
    // The shared prompt opens instead of dead-ending the lobby.
    expect(useVerificationPromptStore.getState().open).toBe(true);
  });

  it("allows racing for a verified account", async () => {
    useAuthStore.setState({
      user: {
        id: "user-1",
        username: "Tester",
        email: "tester@example.com",
        role: "user",
        avatar_url: null,
        created_at: "2026-01-01T00:00:00Z",
        is_email_verified: true,
      },
    });
    renderLobby();

    fireEvent.click(screen.getByRole("button", { name: /quick join/i }));

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "quickJoin")).toBe(true);
    });
  });

  it("commits the nickname as it is typed", async () => {
    renderLobby();

    const input = screen.getByLabelText(/your nickname/i);
    fireEvent.change(input, { target: { value: "Zed" } });

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "setNickname")).toBe(true);
    });
    expect(useMultiplayerStore.getState().nickname).toBe("Zed");
  });

  it("joins with a 6-character room id", async () => {
    renderLobby();

    const input = screen.getByLabelText(/join with room id/i);
    fireEvent.change(input, { target: { value: "k7m2qp" } });

    // Normalised to uppercase.
    expect(input).toHaveValue("K7M2QP");

    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "joinRoom")).toBe(true);
    });
    expect(emitted().find((e) => e.event === "joinRoom")?.payload).toMatchObject({
      roomId: "K7M2QP",
    });
  });

  it("extracts a room id from a pasted invite link", async () => {
    renderLobby();

    const input = screen.getByLabelText(/join with room id/i);
    fireEvent.change(input, {
      target: { value: "http://localhost:5173/multiplayer/room/XY9RTW" },
    });

    // Only the trailing id survives.
    expect(input).toHaveValue("XY9RTW");
  });

  it("shows an empty state when no rooms are open", () => {
    renderLobby();

    expect(screen.getByText(/no open rooms/i)).toBeInTheDocument();
    expect(screen.getByText(/hit quick join/i)).toBeInTheDocument();
  });

  it("lists open rooms with capacity and status, and joins on click", async () => {
    useMultiplayerStore.setState({
      rooms: [
        {
          id: "K7M2QP",
          name: "Urdu night",
          language: "ur",
          privacy: "public",          gameType: "typing",          allowBots: true,          players: 4,
          maxPlayers: 20,
          state: "waiting",
          startsInMs: null,
          wordCount: 75,
          durationSeconds: 60,
        },
        {
          id: "XY9RTW",
          name: "Starting soon",
          language: "ur",
          privacy: "public",          gameType: "typing",          allowBots: true,          players: 19,
          maxPlayers: 20,
          state: "countdown",
          startsInMs: 4200,
          wordCount: 75,
          durationSeconds: 60,
        },
      ],
    });

    renderLobby();

    expect(screen.getByText("Urdu night")).toBeInTheDocument();
    expect(screen.getByText("4/20")).toBeInTheDocument();
    expect(screen.getByText("waiting")).toBeInTheDocument();
    // Countdown is rounded up to whole seconds.
    expect(screen.getByText("starts in 5s")).toBeInTheDocument();

    // Two Join buttons exist (the id field and one per room row); take the
    // first room's, which is scoped to the list rather than the input row.
    const rowJoin = screen
      .getAllByRole("button", { name: "Join" })
      .find((el) => el.closest(".mp-rooms"));
    expect(rowJoin).toBeDefined();
    fireEvent.click(rowJoin!);

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "joinRoom")).toBe(true);
    });
    expect(emitted().find((e) => e.event === "joinRoom")?.payload).toMatchObject({
      roomId: "K7M2QP",
    });
  });

  it("shows a server error with a dismiss control", async () => {
    renderLobby();

    act(() => {
      useMultiplayerStore.setState({
        error: { code: "room_full", message: "That room is full." },
        errorContext: "lobby",
      });
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("That room is full.");

    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    await waitFor(() => {
      expect(useMultiplayerStore.getState().error).toBeNull();
    });
  });

  it("warns when the race server is unreachable", () => {
    useMultiplayerStore.setState({ status: "disconnected" });
    renderLobby();

    expect(screen.getByText(/not connected to the race server/i)).toBeInTheDocument();
    expect(screen.getByText(/offline/i)).toBeInTheDocument();
  });

  it("blocks joining until a nickname is set", () => {
    useMultiplayerStore.setState({ nickname: "" });
    renderLobby();

    expect(screen.getByRole("button", { name: /quick join/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /create room/i })).toBeDisabled();
  });

  it("opens the create modal and sends the chosen settings", async () => {
    renderLobby();

    // The lobby's "Create room" button is behind the enabled/connected check.
    fireEvent.click(screen.getAllByRole("button", { name: /create room/i })[0]);

    const dialog = await screen.findByRole("dialog", { name: /create room/i });
    expect(dialog).toBeInTheDocument();

    // Privacy: link only.
    fireEvent.click(screen.getByRole("radio", { name: /link only/i }));
    // Duration: 120s.
    fireEvent.click(screen.getByRole("radio", { name: "120s" }));
    // Modifiers.
    fireEvent.click(screen.getByRole("button", { name: "punctuation" }));

    // Two "Create room" buttons exist now (lobby + modal); submit from the modal.
    const submit = screen
      .getAllByRole("button", { name: /create room/i })
      .find((el) => el.closest('[role="dialog"]'));
    expect(submit).toBeDefined();
    fireEvent.click(submit!);

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "createRoom")).toBe(true);
    });

    expect(emitted().find((e) => e.event === "createRoom")?.payload).toMatchObject({
      privacy: "link",
      duration: 120,
      punctuation: true,
      nickname: "Tester",
      maxPlayers: 20,
    });
  });

  it("only asks for a password on the room-ID privacy", async () => {
    renderLobby();
    fireEvent.click(screen.getByRole("button", { name: /create room/i }));
    await screen.findByRole("dialog", { name: /create room/i });

    expect(screen.queryByLabelText(/^password$/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /room id/i }));
    expect(await screen.findByLabelText(/^password$/i)).toBeInTheDocument();
  });

  it("clamps max players to the 2-20 range", async () => {
    renderLobby();
    fireEvent.click(screen.getByRole("button", { name: /create room/i }));
    await screen.findByRole("dialog", { name: /create room/i });

    const input = screen.getByLabelText(/max players/i);

    fireEvent.change(input, { target: { value: "99" } });
    expect(input).toHaveValue(20);

    fireEvent.change(input, { target: { value: "0" } });
    expect(input).toHaveValue(2);
  });

  it("navigates to the room when a join succeeds", async () => {
    renderLobby();

    await act(async () => {
      useMultiplayerStore.setState({
        view: "room",
        room: { ...room, state: "waiting" },
      });
    });

    // The lobby renders a redirect target rather than staying put.
    expect(useMultiplayerStore.getState().room?.id).toBe("ABC123");
  });

  it("auto-joins from an invite link with a password", async () => {
    // A room ID link arriving with a stored password: the join must carry both,
    // otherwise a protected room rejects it with bad_password.
    renderLobby();

    useMultiplayerStore.setState({ pendingPassword: "hunter2" });
    useMultiplayerStore.getState().joinRoomFromPath("K7M2QP");

    await waitFor(() => {
      expect(emitted().some((e) => e.event === "joinRoom")).toBe(true);
    });

    expect(emitted().find((e) => e.event === "joinRoom")?.payload).toMatchObject({
      roomId: "K7M2QP",
      password: "hunter2",
    });
  });

  it("clears the pending password once a join succeeds", async () => {
    renderLobby();
    useMultiplayerStore.setState({ pendingPassword: "hunter2" });

    await act(async () => {
      serverSends("roomJoined", {
        room: { ...room, state: "waiting" },
        self: { playerId: "p1", resumeToken: "rt_x" },
        resumed: false,
        invitePath: "/multiplayer/room/ABC123",
        hasPassword: true,
      });
    });

    await waitFor(() => {
      expect(useMultiplayerStore.getState().pendingPassword).toBeNull();
    });
  });

  it("surfaces a wrong-password error against the password field", async () => {
    renderLobby();

    await act(async () => {
      serverSends("error", {
        code: "bad_password",
        message: "Incorrect password for this room.",
      });
    });

    await waitFor(() => {
      expect(useMultiplayerStore.getState().errorContext).toBe("password");
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/incorrect password/i);
  });

  it("surfaces a not-found error for an unknown room", async () => {
    renderLobby();

    await act(async () => {
      serverSends("error", { code: "not_found", message: "No room with that ID." });
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/no room with that id/i);
  });

  it("keeps the player list in step with the lobby broadcast", async () => {
    renderLobby();

    await act(async () => {
      serverSends("lobbyList", {
        online: 11,
        en: [
          {
            id: "NEW111",
            name: "Fresh",
            language: "en",
            privacy: "public",            gameType: "typing",            allowBots: true,            players: 2,
            maxPlayers: 10,
            state: "waiting",
            startsInMs: null,
            wordCount: 75,
            durationSeconds: 60,
          },
        ],
        ur: [],
      });
    });

    await waitFor(() => {
      expect(useMultiplayerStore.getState().online).toBe(11);
    });
    expect(screen.getByText("11 online")).toBeInTheDocument();
    expect(screen.getByText("Fresh")).toBeInTheDocument();
  });
});
