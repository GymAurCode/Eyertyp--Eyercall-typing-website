import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Keyboard, Monitor, Trophy, Zap, GraduationCap } from "lucide-react";
import { GlassButton } from "../components/liquid-glass/GlassButton";
import { GlassCard } from "../components/liquid-glass/GlassCard";
import { GlassModal } from "../components/liquid-glass/GlassModal";
import ThemeLogo from "../components/ThemeLogo";

export default function LandingPage() {
  const navigate = useNavigate();
  const [comingSoonOpen, setComingSoonOpen] = useState(false);

  return (
    <div className="min-h-dvh flex flex-col">
      <main className="flex-1 relative selector w-full">
        {/* Background waves handled via CSS body background (SVG) */}
        {/* Hero Section - Two Column */}
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-12 pt-32 pb-20 px-6 max-w-[var(--container-max)] mx-auto">
          <div className="flex-1 space-y-8">
            <h1 className="text-5xl md:text-7xl font-bold tracking-tight text-[var(--text)] leading-[1.1]">
              Typing practice,<br />
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-[var(--accent)] to-[var(--text-subtle)]">made simple.</span>
            </h1>
            <p className="text-lg md:text-xl text-[var(--text-muted)] max-w-xl leading-relaxed">
              Premium typing practice, speed tests, accuracy training, structured
              learning, and competitive leaderboards. Built for speed and focus.
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <GlassButton variant="primary" size="lg" onClick={() => navigate("/")} className="w-full sm:w-auto">
                <ArrowRight size={18} />
                <span className="ml-2">Open EyerType</span>
              </GlassButton>
              <GlassButton variant="secondary" size="lg" onClick={() => navigate("/learn")} className="w-full sm:w-auto">
                <Monitor size={18} />
                <span className="ml-2">Start Learning</span>
              </GlassButton>
            </div>
          </div>

          <div className="flex-1 w-full max-w-[520px]">
            <img src="/eyertype-assets/illustrations/hero-keyboard.svg" alt="" className="w-full h-auto block" />
          </div>
        </div>

        {/* Product Selection */}
        <div className="relative z-10 px-6 max-w-[var(--container-max)] mx-auto pb-20">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <GlassCard padding="lg" className="flex items-center gap-6">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center">
                <ThemeLogo alt="" className="h-full w-full object-contain" />
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-bold text-[var(--text)] mb-1">EyerType</h3>
                <p className="text-sm text-[var(--text-muted)] mb-4">The core typing application for speed and accuracy.</p>
                <GlassButton variant="primary" size="sm" onClick={() => navigate("/")}>Open App</GlassButton>
              </div>
            </GlassCard>
            <GlassCard padding="lg" className="flex items-center gap-6">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--glass-radius-lg)] bg-[var(--warning-soft)]">
                <GraduationCap size={24} className="text-[var(--warning)]" />
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-bold text-[var(--text)] mb-1">IELTS Practice</h3>
                <p className="text-sm text-[var(--text-muted)] mb-4">Structured typing practice for IELTS candidates.</p>
                <GlassButton variant="secondary" size="sm" onClick={() => setComingSoonOpen(true)}>Coming Soon</GlassButton>
              </div>
            </GlassCard>
          </div>
        </div>

        {/* Features Section */}
        <div className="relative z-10 px-6 max-w-[var(--container-max)] mx-auto pb-32">
          <h2 className="text-3xl font-bold text-[var(--text)] text-center mb-12">Designed for mastery</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[
              { icon: Zap, title: "Speed", desc: "Real-time WPM" },
              { icon: Keyboard, title: "Accuracy", desc: "Detailed tracking" },
              { icon: GraduationCap, title: "Lessons", desc: "Structured paths" },
              { icon: Trophy, title: "Progress", desc: "Performance stats" },
            ].map((feature) => (
              <GlassCard key={feature.title} padding="md" className="flex flex-col items-center text-center">
                <feature.icon size={24} className="text-[var(--accent)] mb-4" />
                <h4 className="font-semibold text-[var(--text)]">{feature.title}</h4>
                <p className="text-xs text-[var(--text-muted)]">{feature.desc}</p>
              </GlassCard>
            ))}
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--glass-border)] bg-[var(--surface)] py-6 px-6 backdrop-blur-[var(--glass-blur-sm)]">
        <div className="max-w-[var(--container-max)] mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <span>EyerType — Premium Liquid Glass Typing Platform</span>
          <div className="flex gap-4">
            <Link to="/about" className="hover:text-[var(--text)] transition-colors">About</Link>
            <Link to="/leaderboard" className="hover:text-[var(--text)] transition-colors">Leaderboard</Link>
            <Link to="/settings" className="hover:text-[var(--text)] transition-colors">Settings</Link>
          </div>
        </div>
      </footer>

      {comingSoonOpen && (
        <GlassModal
          open={comingSoonOpen}
          onClose={() => setComingSoonOpen(false)}
          title="IELTS Practice"
          description="Professional IELTS typing practice is coming soon."
          size="md"
        >
          <div className="lg-coming-soon">
            <div className="lg-coming-soon-illustration">
              <img src="/eyertype-assets/illustrations/ielts-book.webp" alt="IELTS" />
            </div>
            <span className="lg-coming-soon-badge">Coming Soon</span>
            <h3 className="lg-coming-soon-title">IELTS Practice</h3>
            <p className="lg-coming-soon-description">
              Prepare for IELTS with structured typing drills, timed essays, and
              accuracy scoring. Launching soon.
            </p>
          </div>
          <div className="lg-modal-footer">
            <GlassButton variant="ghost" onClick={() => setComingSoonOpen(false)}>Got it</GlassButton>
          </div>
        </GlassModal>
      )}
    </div>
  );
}
