import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { GlassButton } from "../components/liquid-glass/GlassButton";
import { GlassCard } from "../components/liquid-glass/GlassCard";
import { LottiePlayer } from "../components/liquid-glass";
import workingManAnimation from "../assets/working-man.json";

export default function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-5 py-10">
      <GlassCard
        strong
        padding="lg"
        className="grid w-full max-w-4xl items-center gap-8 md:grid-cols-2 md:gap-12"
      >
        <div className="order-2 text-center md:order-1 md:text-left">
          <p className="mb-3 text-sm font-bold uppercase tracking-[0.2em] text-[var(--accent)]">
            404 · Page not found
          </p>
          <h1 className="mb-4 text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
            Looks like this page is still working on itself.
          </h1>
          <p className="mb-7 text-sm leading-6 text-[var(--text-muted)]">
            The page may have moved, or the address might be mistyped. Let’s
            get you back to typing.
          </p>
          <GlassButton variant="primary" onClick={() => navigate("/")}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to home</span>
          </GlassButton>
        </div>

        <div
          className="order-1 mx-auto aspect-[3/2] w-full max-w-[420px] overflow-hidden md:order-2"
          role="img"
          aria-label="Animation of a man working at a desk"
        >
          <LottiePlayer
            data={workingManAnimation}
            className="h-full w-full"
            style={{ display: "block", width: "100%", height: "100%" }}
            fallback={<span aria-hidden="true" />}
          />
        </div>
      </GlassCard>
    </div>
  );
}
