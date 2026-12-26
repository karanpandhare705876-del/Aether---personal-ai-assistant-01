import React, { useEffect, useState } from "react";
import {
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Timer,
  Undo2,
  Zap,
} from "lucide-react";
import type { AnimationSettingsState } from "../types/aether";
import type { AppDisplaySettings } from "../utils/displaySettings";
import {
  HOLOGRAM_ANIMATION_STYLES,
  HOLOGRAM_THEME_PRESETS,
  type HologramAnimationStyle,
  type HologramLayerState,
  type HologramPresetId,
  type HologramVisualSettings,
  applyPresetToLayer,
  formatRemainingDuration,
  resetLayerToDefault,
  restorePreviousLayerTheme,
} from "../utils/hologramTheme";

interface HologramSettingsPanelProps {
  settings: HologramVisualSettings;
  onChange: (next: HologramVisualSettings) => void;
  animationSettings?: AnimationSettingsState;
  onUpdateAnimationSettings?: (next: AnimationSettingsState) => void;
  displaySettings?: AppDisplaySettings;
  onUpdateDisplaySettings?: (next: AppDisplaySettings) => void;
}

const DURATION_OPTIONS: ReadonlyArray<{ label: string; minutes: number | null }> = [
  { label: "Permanent", minutes: null },
  { label: "15m", minutes: 15 },
  { label: "30m", minutes: 30 },
  { label: "1h", minutes: 60 },
  { label: "2h", minutes: 120 },
];

export const HologramSettingsPanel: React.FC<HologramSettingsPanelProps> = ({
  settings,
  onChange,
  animationSettings,
  onUpdateAnimationSettings,
  displaySettings,
  onUpdateDisplaySettings,
}) => {
  const [activeTab, setActiveTab] = useState<"aeris" | "core" | "shared">("aeris");
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null);
  const [customMinutes, setCustomMinutes] = useState<string>("45");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasTimedOverride = Boolean(
    settings.aeris.override || settings.core.override
  );

  useEffect(() => {
    if (!hasTimedOverride) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasTimedOverride]);

  const updateLayer = (
    target: "aeris" | "core",
    patch: Partial<HologramLayerState>
  ) => {
    onChange({
      ...settings,
      [target]: {
        ...settings[target],
        ...patch,
      },
    });
  };

  const handleSelectPreset = (
    target: "aeris" | "core",
    preset: HologramPresetId
  ) => {
    const durationToApply =
      selectedDuration === -1
        ? Math.max(1, Number(customMinutes) || 30)
        : selectedDuration;
    onChange({
      ...settings,
      [target]: applyPresetToLayer(settings[target], preset, {
        customColor:
          preset === "custom" ? settings[target].coreColor : undefined,
        durationMinutes: durationToApply,
      }),
    });
  };

  const applySharedPlayback = (mode: "start" | "pause" | "stop") => {
    const patch: Partial<HologramLayerState> =
      mode === "start"
        ? { paused: false, stopped: false }
        : mode === "pause"
        ? { paused: true, stopped: false }
        : { paused: false, stopped: true };
    onChange({
      ...settings,
      aeris: { ...settings.aeris, ...patch },
      core: { ...settings.core, ...patch },
    });
  };

  const renderLayerControls = (target: "aeris" | "core") => {
    const layer = settings[target];
    const isAeris = target === "aeris";
    const override = layer.override;

    return (
      <div className="space-y-3.5" data-testid={`holo-settings-${target}`}>
        {override && override.expiresAt > nowMs && (
          <div
            data-testid={`holo-timer-badge-${target}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/35 bg-sky-950/30 px-2.5 py-2 text-[11px] text-white"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <Timer className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              <span className="truncate">
                Timed theme ·{" "}
                <strong className="font-mono tabular-nums">
                  {formatRemainingDuration(override.expiresAt, nowMs)}
                </strong>{" "}
                left
              </span>
            </span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  [target]: restorePreviousLayerTheme(layer),
                })
              }
              className="shrink-0 rounded-md border border-white/15 bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white hover:border-sky-400/60 cursor-pointer"
            >
              Restore
            </button>
          </div>
        )}

        {/* Preset Color Themes */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-neutral-300">
              Color Theme Preset
            </span>
            <span className="text-[10.5px] capitalize text-neutral-400">
              {layer.preset}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {HOLOGRAM_THEME_PRESETS.map((preset) => {
              const active = layer.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`holo-${target}-preset-${preset.id}`}
                  onClick={() => handleSelectPreset(target, preset.id)}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-sky-400/70 bg-sky-500/15 text-white"
                      : "border-white/10 bg-black/55 text-neutral-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full shrink-0 border border-white/25"
                    style={{ background: preset.swatchGradient }}
                  />
                  <span className="truncate">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Duration Selector for Preset Changes */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-neutral-300">
            Theme Duration (next preset apply)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {DURATION_OPTIONS.map((opt) => {
              const active = selectedDuration === opt.minutes;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setSelectedDuration(opt.minutes)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? "border-sky-400/60 bg-sky-500/18 text-white"
                      : "border-white/10 bg-black/50 text-neutral-400 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedDuration(-1)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                selectedDuration === -1
                  ? "border-sky-400/60 bg-sky-500/18 text-white"
                  : "border-white/10 bg-black/50 text-neutral-400 hover:text-white"
              }`}
            >
              Custom
            </button>
          </div>
          {selectedDuration === -1 && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="number"
                min={1}
                max={1440}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                aria-label="Custom duration in minutes"
                className="w-24 rounded-lg border border-white/15 bg-black px-2.5 py-1 text-xs font-mono tabular-nums text-white focus:border-sky-400/60 focus:outline-none"
              />
              <span className="text-[11px] text-neutral-400">minutes</span>
            </div>
          )}
        </div>

        {/* Fine Color Pickers */}
        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="block text-[10.5px] text-neutral-400">
              Core Color
            </span>
            <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/60 px-1.5 py-1">
              <input
                type="color"
                value={layer.coreColor}
                data-testid={`holo-${target}-core-color`}
                onChange={(e) =>
                  updateLayer(target, {
                    preset: "custom",
                    coreColor: e.target.value,
                    autoCycle: false,
                  })
                }
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[10px] text-neutral-200 truncate">
                {layer.coreColor}
              </span>
            </div>
          </label>

          <label className="space-y-1">
            <span className="block text-[10.5px] text-neutral-400">
              {isAeris ? "Aura Color" : "Ring Color"}
            </span>
            <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/60 px-1.5 py-1">
              <input
                type="color"
                value={isAeris ? layer.auraColor : layer.ringColor}
                data-testid={`holo-${target}-secondary-color`}
                onChange={(e) =>
                  updateLayer(
                    target,
                    isAeris
                      ? { preset: "custom", auraColor: e.target.value, autoCycle: false }
                      : { preset: "custom", ringColor: e.target.value, autoCycle: false }
                  )
                }
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[10px] text-neutral-200 truncate">
                {isAeris ? layer.auraColor : layer.ringColor}
              </span>
            </div>
          </label>

          <label className="space-y-1">
            <span className="block text-[10.5px] text-neutral-400">
              Particles
            </span>
            <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/60 px-1.5 py-1">
              <input
                type="color"
                value={layer.particleColor}
                data-testid={`holo-${target}-particle-color`}
                onChange={(e) =>
                  updateLayer(target, {
                    preset: "custom",
                    particleColor: e.target.value,
                    autoCycle: false,
                  })
                }
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[10px] text-neutral-200 truncate">
                {layer.particleColor}
              </span>
            </div>
          </label>
        </div>

        {/* Animation Style */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-neutral-300">
            Animation Style
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {HOLOGRAM_ANIMATION_STYLES.map((st) => {
              const active = layer.animationStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    updateLayer(target, {
                      animationStyle: st.id as HologramAnimationStyle,
                      autoCycle: st.id === "rainbow" ? true : layer.autoCycle,
                      paused: false,
                      stopped: false,
                    })
                  }
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? "border-sky-400/60 bg-sky-500/18 text-white"
                      : "border-white/10 bg-black/50 text-neutral-400 hover:text-white"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-2.5 pt-1">
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-neutral-300">
                {isAeris ? "Animation Speed" : "Rotation Speed"}
              </span>
              <span className="font-mono tabular-nums text-white">
                {layer.animationSpeed.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min="0.3"
              max="2.5"
              step="0.05"
              value={layer.animationSpeed}
              onChange={(e) =>
                updateLayer(target, { animationSpeed: Number(e.target.value) })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-neutral-300">
                {isAeris ? "Glow Intensity" : "Energy Intensity"}
              </span>
              <span className="font-mono tabular-nums text-white">
                {Math.round(layer.glowIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.3"
              max="2.0"
              step="0.05"
              value={layer.glowIntensity}
              onChange={(e) =>
                updateLayer(target, { glowIntensity: Number(e.target.value) })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>

          {!isAeris && (
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-neutral-300">Particle Density</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(layer.particleDensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.3"
                max="1.6"
                step="0.05"
                value={layer.particleDensity}
                onChange={(e) =>
                  updateLayer(target, {
                    particleDensity: Number(e.target.value),
                  })
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
            </label>
          )}

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-neutral-300">Color Transition Speed</span>
              <span className="font-mono tabular-nums text-white">
                {layer.colorTransitionSpeed.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="3.0"
              step="0.05"
              value={layer.colorTransitionSpeed}
              onChange={(e) =>
                updateLayer(target, {
                  colorTransitionSpeed: Number(e.target.value),
                })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </label>
        </div>

        {/* Auto Color Cycling Toggle */}
        <button
          type="button"
          data-testid={`holo-${target}-autocycle-btn`}
          aria-pressed={layer.autoCycle}
          onClick={() =>
            updateLayer(target, {
              autoCycle: !layer.autoCycle,
              paused: false,
              stopped: false,
            })
          }
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
            layer.autoCycle
              ? "border-sky-400/55 bg-sky-500/15 text-white"
              : "border-white/10 bg-black/55 text-neutral-300 hover:border-white/25 hover:text-white"
          }`}
        >
          <span>Automatic Color Cycling</span>
          <span className="font-mono text-[11px]">
            {layer.autoCycle ? "ON" : "OFF"}
          </span>
        </button>
      </div>
    );
  };

  const anyPaused = settings.aeris.paused || settings.core.paused;
  const anyStopped = settings.aeris.stopped && settings.core.stopped;
  const canRestoreAny = Boolean(settings.aeris.override || settings.core.override);

  return (
    <section
      data-testid="settings-hologram-animation-panel"
      className="rounded-xl border border-white/10 bg-[#070c18] p-3.5 space-y-3.5"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 text-sky-300 shrink-0" />
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-white">
            Hologram &amp; Animation
          </h3>
          <p className="text-[10.5px] text-neutral-400">
            Independent colors, cycling, speed, intensity &amp; timers
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-black/70 p-0.5">
        {(
          [
            { id: "aeris", label: "AERIS" },
            { id: "core", label: "AETHER Core" },
            { id: "shared", label: "Shared" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`holo-settings-tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-md px-2 py-1.5 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? "bg-sky-500/22 text-white"
                : "text-neutral-400 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "aeris" && renderLayerControls("aeris")}
      {activeTab === "core" && renderLayerControls("core")}

      {activeTab === "shared" && (
        <div className="space-y-3" data-testid="holo-settings-shared">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="holo-shared-start-btn"
              onClick={() => applySharedPlayback("start")}
              className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-[11px] font-medium cursor-pointer transition-colors ${
                !anyPaused && !anyStopped
                  ? "border-sky-400/60 bg-sky-500/18 text-white"
                  : "border-white/10 bg-black/55 text-neutral-300 hover:text-white"
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Start</span>
            </button>
            <button
              type="button"
              data-testid="holo-shared-pause-btn"
              onClick={() => applySharedPlayback("pause")}
              className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-[11px] font-medium cursor-pointer transition-colors ${
                anyPaused
                  ? "border-sky-400/60 bg-sky-500/18 text-white"
                  : "border-white/10 bg-black/55 text-neutral-300 hover:text-white"
              }`}
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </button>
            <button
              type="button"
              data-testid="holo-shared-stop-btn"
              onClick={() => applySharedPlayback("stop")}
              className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-[11px] font-medium cursor-pointer transition-colors ${
                anyStopped
                  ? "border-sky-400/60 bg-sky-500/18 text-white"
                  : "border-white/10 bg-black/55 text-neutral-300 hover:text-white"
              }`}
            >
              <Square className="h-3 w-3" />
              <span>Stop</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="holo-shared-reset-btn"
              onClick={() =>
                onChange({
                  ...settings,
                  aeris: resetLayerToDefault("aeris"),
                  core: resetLayerToDefault("core"),
                })
              }
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-black/55 px-2.5 py-2 text-[11px] font-medium text-neutral-200 hover:border-white/25 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Appearance</span>
            </button>
            <button
              type="button"
              data-testid="holo-shared-restore-btn"
              disabled={!canRestoreAny}
              onClick={() =>
                onChange({
                  ...settings,
                  aeris: restorePreviousLayerTheme(settings.aeris),
                  core: restorePreviousLayerTheme(settings.core),
                })
              }
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-black/55 px-2.5 py-2 text-[11px] font-medium text-neutral-200 hover:border-white/25 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Restore Previous</span>
            </button>
          </div>

          {animationSettings && onUpdateAnimationSettings && (
            <div className="space-y-2 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs text-neutral-200">
                  <Zap className="h-3.5 w-3.5 text-sky-300" />
                  <span>Performance Quality</span>
                </span>
                <div className="inline-flex rounded-lg border border-white/10 bg-black/70 p-0.5">
                  {(["low", "medium", "high"] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() =>
                        onUpdateAnimationSettings({
                          ...animationSettings,
                          quality: tier,
                        })
                      }
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                        animationSettings.quality === tier
                          ? "bg-sky-500/22 text-white"
                          : "text-neutral-400 hover:text-white"
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {displaySettings && onUpdateDisplaySettings && (
            <button
              type="button"
              data-testid="holo-shared-reduced-motion-btn"
              aria-pressed={Boolean(displaySettings.reducedMotion)}
              onClick={() =>
                onUpdateDisplaySettings({
                  ...displaySettings,
                  reducedMotion: !displaySettings.reducedMotion,
                })
              }
              className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                displaySettings.reducedMotion
                  ? "border-sky-400/55 bg-sky-500/15 text-white"
                  : "border-white/10 bg-black/55 text-neutral-200 hover:border-white/25"
              }`}
            >
              <span>Reduced-Motion Mode</span>
              <span className="font-mono text-[11px]">
                {displaySettings.reducedMotion ? "ON" : "OFF"}
              </span>
            </button>
          )}
        </div>
      )}
    </section>
  );
};
