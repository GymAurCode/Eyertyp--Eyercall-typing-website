import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SplashScene, type CameraPresetId } from './components/SplashScene';
import { SPLASH_WORD } from './scene/keyboardLayout';

/*
 * EYERTYPE intro experience.
 *
 * This is the interactive 3D splash: a mechanical keyboard on a studio desk,
 * an articulated typist, and a live readout. It owns the scene and the control
 * dock; the session bookkeeping and the fade into the site live one level up
 * in `components/SplashScreen`.
 *
 * Handoff is deliberate: the header's "Enter Website" button and Escape
 * (handled by the host) call `onEnter` at any time. Once the character has
 * typed EYERTYPE, the stage dims behind a soft curtain and the two-way choice
 * fades up: "Stay" lifts the curtain and keeps the studio alive, while
 * "Continue to Website" hands off. The host records that the intro was seen
 * so it does not replay later in the same session.
 */

const CAMERA_LABELS: { id: CameraPresetId; label: string }[] = [
  { id: 'hero', label: 'Studio 3/4' },
  { id: 'keyboard', label: 'Keyboard' },
  { id: 'character', label: 'Character' },
  { id: 'overShoulder', label: 'Over Shoulder' },
];

type SplashExperienceProps = {
  /** Leave the intro and reveal the site. */
  onEnter: () => void;
  /** Let the host start mounting the site behind the black handoff. */
  onReady?: () => void;
  /** Stop the render loop while the host fades the whole intro away. */
  closing?: boolean;
};

export default function SplashExperience({ onEnter, onReady, closing = false }: SplashExperienceProps) {
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [cameraPresetTick, setCameraPresetTick] = useState(0);
  const [replayTick, setReplayTick] = useState(0);
  const [autoLoop, setAutoLoop] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [typingSpeed, setTypingSpeed] = useState(1);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [typedText, setTypedText] = useState('');
  const [isSplashMode, setIsSplashMode] = useState(true);

  /**
   * The post-intro curtain. The stage dims first ("dimming"), then the
   * Stay / Continue choice fades up over it ("ready"); "leaving" plays the
   * curtain back out when the visitor chooses to stay.
   */
  const [choicePhase, setChoicePhase] = useState<'hidden' | 'dimming' | 'ready' | 'leaving'>(
    'hidden',
  );
  const choiceTimerRef = useRef(0);
  const continueButtonRef = useRef<HTMLButtonElement | null>(null);

  const handleTypedUpdate = useCallback(
    (typed: string, complete: boolean, splashActive: boolean) => {
      setTypedText(typed);
      setIsSplashMode(splashActive);

      if (complete && splashActive) {
        // The intro has made its point: stop auto-replaying behind the choice.
        setAutoLoop(false);
        window.clearTimeout(choiceTimerRef.current);
        setChoicePhase('dimming');
        choiceTimerRef.current = window.setTimeout(() => setChoicePhase('ready'), 700);
      } else if (!splashActive) {
        // The visitor took over the keyboard; the scripted moment is gone.
        window.clearTimeout(choiceTimerRef.current);
        setChoicePhase('hidden');
      }
    },
    [],
  );

  useEffect(() => {
    if (choicePhase === 'ready') {
      onReady?.();
      continueButtonRef.current?.focus();
    }
  }, [choicePhase, onReady]);

  useEffect(() => () => window.clearTimeout(choiceTimerRef.current), []);

  const handleSelectCamera = (id: CameraPresetId) => {
    setCameraPreset(id);
    setCameraPresetTick((t) => t + 1);
  };

  const handleReplay = () => {
    window.clearTimeout(choiceTimerRef.current);
    setChoicePhase('hidden');
    setReplayTick((t) => t + 1);
  };

  /** Lower the curtain, then leave the studio running behind the site CTA. */
  const handleStay = () => {
    window.clearTimeout(choiceTimerRef.current);
    setChoicePhase('leaving');
    choiceTimerRef.current = window.setTimeout(() => setChoicePhase('hidden'), 650);
  };

  const handleContinue = () => {
    window.clearTimeout(choiceTimerRef.current);
    onEnter();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'h' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setDockCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e1015] text-[#f3f2ee] select-none">
      {/* Full-viewport 60fps Three.js Scene */}
      <SplashScene
        cameraPreset={cameraPreset}
        cameraPresetTick={cameraPresetTick}
        replayTick={replayTick}
        autoLoop={autoLoop}
        soundEnabled={soundEnabled}
        typingSpeed={typingSpeed}
        paused={closing || choicePhase === 'ready'}
        onTypedUpdate={handleTypedUpdate}
      />

      {/* HUD chrome: all of it lifts away before the black curtain settles. */}
      <div
        className={`splash-hud${choicePhase !== 'hidden' ? ' splash-hud--hidden' : ''}`}
        aria-hidden={choicePhase !== 'hidden'}
      >
      {/* Top Navigation / Brand Header */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-10 flex items-center justify-between px-6 py-5 md:px-10">
        <div className="pointer-events-auto flex items-baseline gap-3">
          <span className="text-lg font-bold tracking-[0.14em] text-[#f5f3ee] whitespace-nowrap shrink-0">
            EYERTYPE
          </span>
          <span className="hidden sm:inline text-xs text-[#9ca3af] whitespace-nowrap">
            Interactive 3D Splash
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onEnter}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2dd4bf] px-4 py-2 text-xs font-semibold text-[#04110f] transition-colors hover:bg-[#5eead4] cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Enter Website</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Upper-Center Synchronized Splash Readout (Zero center occlusion) */}
      <div className="pointer-events-none fixed top-24 left-0 right-0 z-10 flex flex-col items-center px-4">
        <div className="flex flex-col items-center gap-2">
          <div
            className="flex items-center gap-2 sm:gap-3.5"
            aria-label={`Typing ${SPLASH_WORD}`}
            style={{ textShadow: '0 2px 18px rgba(14, 16, 21, 0.95), 0 1px 3px rgba(14, 16, 21, 0.9)' }}
          >
            {isSplashMode ? (
              SPLASH_WORD.split('').map((char, idx) => {
                const typedChar = typedText[idx];
                const isTyped = Boolean(typedChar);
                const isNext = idx === typedText.length;
                return (
                  <span
                    key={`${char}-${idx}`}
                    className={`font-mono-tabular text-2xl sm:text-3xl md:text-4xl font-semibold tracking-wider transition-all duration-150 ${
                      isTyped
                        ? 'text-[#f8f6f0] translate-y-0'
                        : isNext
                          ? 'text-[#2dd4bf]/80 translate-y-0.5'
                          : 'text-white/[0.15] translate-y-0.5'
                    }`}
                  >
                    {char}
                  </span>
                );
              })
            ) : (
              <span className="font-mono-tabular text-2xl sm:text-3xl font-semibold tracking-[0.18em] text-[#f8f6f0]">
                {typedText || '_'}
              </span>
            )}
          </div>
          <p
            className="text-xs text-[#9ca3af] tracking-wide"
            style={{ textShadow: '0 1px 10px rgba(14, 16, 21, 0.95)' }}
          >
            {isSplashMode
              ? 'Press any key or click a 3D keycap to take over'
              : 'Live typing active · Click Replay to reset EYERTYPE'}
          </p>
        </div>
      </div>

      {/* Collapsible Unified Bottom Control Dock (Solid/RGBA, zero backdrop-blur over WebGL) */}
      <div
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center transition-transform duration-300 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
        }`}
        style={{ maxWidth: 'min(940px, 95vw)' }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/[0.12] bg-[#161922]/95 px-3.5 py-1.5 text-[11px] font-medium text-[#b5bcc9] hover:text-white cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 rounded-xl border border-white/[0.12] bg-[#161922]/95 px-3.5 py-2.5 shadow-2xl">
          {/* Camera Angle Presets */}
          <div className="flex items-center gap-1 rounded-lg bg-[#0f1118] p-1">
            {CAMERA_LABELS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => handleSelectCamera(cam.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  cameraPreset === cam.id
                    ? 'bg-[#262b38] text-[#f8f6f0]'
                    : 'text-[#9ca3af] hover:text-[#f3f2ee]'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:block h-5 w-px bg-white/10" aria-hidden="true" />

          {/* Replay & Loop Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1e222d] px-3 py-1.5 text-xs font-medium text-[#f3f2ee] hover:bg-[#282d3b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#2dd4bf]" />
              <span>Replay</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoLoop((l) => !l)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                autoLoop
                  ? 'border-[#2dd4bf]/40 bg-[#2dd4bf]/[0.15] text-[#99f6e4]'
                  : 'border-white/10 bg-[#1e222d] text-[#9ca3af] hover:text-[#f3f2ee]'
              }`}
            >
              {autoLoop ? 'Loop On' : 'Loop Off'}
            </button>

            <button
              type="button"
              onClick={() => setTypingSpeed((s) => (s === 1 ? 1.45 : 1))}
              className="font-mono-tabular rounded-lg border border-white/10 bg-[#1e222d] px-2.5 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#282d3b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Toggle typing speed"
            >
              {typingSpeed === 1 ? '1.0x' : '1.5x'}
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1e222d] px-2.5 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#282d3b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label={soundEnabled ? 'Mute keyboard audio' : 'Enable keyboard audio'}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#2dd4bf]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#6b7280]" />
              )}
              <span className="hidden md:inline">{soundEnabled ? 'Sound' : 'Muted'}</span>
            </button>
          </div>
        </div>
      </div>
      </div>

      {/*
       * The post-intro handoff. The studio fades to black; once the curtain is
       * fully down, the only things left on screen are the two choices.
       */}
      {choicePhase !== 'hidden' && (
        <div
          className="splash-choice"
          data-phase={choicePhase}
          aria-hidden={choicePhase !== 'ready'}
          onKeyDown={(event) => {
            // Keep stray keystrokes from reaching the 3D scene while choosing.
            if (event.key !== 'Escape') event.stopPropagation();
          }}
        >
          <div className="splash-choice__curtain" aria-hidden="true" />

          {choicePhase !== 'dimming' && (
            <div className="splash-choice__actions" role="group" aria-label="Splash options">
              <button
                ref={continueButtonRef}
                type="button"
                onClick={handleContinue}
                className="splash-choice__button splash-choice__button--primary"
              >
                <span>Continue to website</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleStay}
                className="splash-choice__button splash-choice__button--secondary"
              >
                Stay on simulator
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
