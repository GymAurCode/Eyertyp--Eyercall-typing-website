import { useEffect } from "react";
import { GraduationCap } from "lucide-react";
import LearningApp from "../learning/LearningApp";
import { PageHeader, PageShell } from "../components/ui";
import { GlassCard, GlassButton } from "../components/liquid-glass";

export default function LearnPage() {
  useEffect(() => {
    document.title = "Learn — EyerType";
  }, []);

  return (
    <PageShell>
      <div className="max-w-5xl mx-auto">
        <PageHeader
          icon={<GraduationCap size={22} />}
          title="Learn"
          subtitle="Master touch typing with structured lessons and guided practice."
          actions={
            <GlassButton variant="primary">
              Start Lesson <span aria-hidden="true">▸</span>
            </GlassButton>
          }
        />

        <GlassCard padding="none" className="min-h-[600px] flex flex-col">
          <div className="flex flex-col lg:flex-row gap-8 min-h-0">
            {/* Left: learning illustration */}
            <div className="lg:w-1/2 flex flex-col items-center justify-center p-8 bg-[var(--surface-hover)] rounded-b-[var(--glass-radius-lg)] lg:rounded-b-none lg:rounded-l-[var(--glass-radius-lg)]">
              <div className="w-full max-w-md mb-8">
                <img
                  src="/eyertype-assets/illustrations/learn-keyboard.webp"
                  alt="Learning keyboard"
                  className="w-full h-auto block drop-shadow-[0_24px_48px_hsl(var(--shadow-color)/0.15)]"
                />
              </div>
              <p className="text-center text-sm text-[var(--text-muted)] leading-relaxed">
                Guided lessons take you from home row to advanced typing, with
                finger-placement guidance on every key.
              </p>
            </div>

            {/* Right: learning app */}
            <div className="flex-1 min-h-0 overflow-hidden">
              <LearningApp />
            </div>
          </div>
        </GlassCard>
      </div>
    </PageShell>
  );
}
