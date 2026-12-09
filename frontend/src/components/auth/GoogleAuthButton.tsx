import { useEffect, useRef, useState } from "react";

type GoogleCredentialResponse = { credential?: string };
type GoogleIdentity = {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        callback: (response: GoogleCredentialResponse) => void;
        auto_select: boolean;
      }) => void;
      renderButton: (
        element: HTMLElement,
        options: {
          theme: "outline" | "filled_black";
          size: "large";
          text: "continue_with";
          shape: "pill" | "rectangular";
          width: number;
        },
      ) => void;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";
const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

export function isGoogleAuthConfigured(): boolean {
  return Boolean(clientId);
}

export function GoogleAuthButton({
  onCredential,
  busy = false,
}: {
  onCredential: (credential: string) => void;
  busy?: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(Boolean(clientId));

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    const renderGoogleButton = () => {
      const mount = mountRef.current;
      if (!active || !mount) return;
      if (!window.google) {
        setUnavailable(true);
        setLoading(false);
        return;
      }
      setUnavailable(false);
      setLoading(false);
      try {
        window.google.accounts.id.initialize({
          client_id: clientId,
          auto_select: false,
          callback: ({ credential }) => {
            if (active && credential) onCredentialRef.current(credential);
          },
        });
        window.google.accounts.id.renderButton(mount, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          width: Math.min(400, Math.max(120, mount.clientWidth)),
        });
      } catch {
        setUnavailable(true);
      }
    };

    let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (window.google) {
      renderGoogleButton();
    } else {
      if (!script) {
        script = document.createElement("script");
        script.src = SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      const handleError = () => {
        if (active) {
          setUnavailable(true);
          setLoading(false);
        }
      };
      script.addEventListener("load", renderGoogleButton);
      script.addEventListener("error", handleError, { once: true });
      return () => {
        active = false;
        script?.removeEventListener("load", renderGoogleButton);
        script?.removeEventListener("error", handleError);
      };
    }
    return () => {
      active = false;
      script?.removeEventListener("load", renderGoogleButton);
    };
  }, []);

  return (
    <div className="google-auth">
      {busy ? (
        <p className="google-auth__unavailable" role="status">Signing in securely…</p>
      ) : unavailable || !clientId ? (
        <p className="google-auth__unavailable" role="status">
          Google sign-in is not configured. Please use email and password or contact support.
        </p>
      ) : loading ? (
        <p className="google-auth__unavailable" role="status">Loading Google sign-in…</p>
      ) : null}
      <div
        ref={mountRef}
        className="google-auth__button"
        style={{ visibility: busy || unavailable || loading || !clientId ? "hidden" : undefined }}
      />
    </div>
  );
}
