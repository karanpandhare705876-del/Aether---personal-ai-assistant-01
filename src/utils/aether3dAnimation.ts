import type {
  AetherActivityState,
  AnimationQualityTier,
  AnimationSettingsState,
  HologramExpression,
  InteractionSettingsState,
} from "../types/aether";

export const DEFAULT_ANIMATION_SETTINGS: AnimationSettingsState = {
  quality: "high",
  autoAdaptMobile: true,
  effects: {
    particles: true,
    orbitalRings: true,
    lightningWaves: true,
    energyWings: true,
    scanSweep: true,
    facialExpressions: true,
  },
  sleepTimeoutSec: 90,
};

export const DEFAULT_INTERACTION_SETTINGS: InteractionSettingsState = {
  preferredInterface: "unified",
  communicationMode: "text_voice",
  voiceResponseMode: "auto_speak",
  micMode: "push_to_talk",
  paused: false,
  continuousVoiceConversation: false,
};

export interface ResolvedAnimationBudget {
  tier: AnimationQualityTier;
  pixelRatioCap: number;
  orbitalParticleCount: number;
  ambientParticleCount: number;
  particleTrailSegments: number;
  energyStreamCount: number;
  ringSegments: number;
  arcSegments: number;
  enablePlasmaShader: boolean;
  enableLightning: boolean;
  enableWingsGlow: boolean;
  enableScanSweep: boolean;
  enableParticles: boolean;
  enableOrbitalRings: boolean;
  enableFacialExpressions: boolean;
}

export interface CoreOrbStateParams {
  primaryHex: number;
  secondaryHex: number;
  abyssColorHex: number;
  pulseSpeed: number;
  pulseDepth: number;
  ringSpeedMult: number;
  arcEnergy: number;
  arcSpeed: number;
  shockwaveRate: number;
  scaleBias: number;
  particleRiseSpeed: number;
  coreOpacity: number;
  fresnelPower: number;
}

export interface HologramStateParams {
  hoverSpeed: number;
  hoverAmp: number;
  swayAmp: number;
  headTiltX: number;
  headTiltY: number;
  headTiltZ: number;
  wingSpread: number;
  wingFlutter: number;
  gestureEnergy: number;
  scanSpeed: number;
  browOffsetY: number;
  browTilt: number;
  mouthSmile: number;
  mouthWidth: number;
  eyeScaleY: number;
  glowOpacity: number;
}

export function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return false;
  try {
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (!dbg) return false;
    const rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "").toLowerCase();
    return /swiftshader|llvmpipe|software|mesa/.test(rendererStr);
  } catch {
    return false;
  }
}

export function resolveAnimationBudget(
  settings: AnimationSettingsState,
  isMobileViewport: boolean,
  isSoftwareGl: boolean
): ResolvedAnimationBudget {
  let tier: AnimationQualityTier = settings.quality;
  const deviceMem =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const isLowRamDevice = typeof deviceMem === "number" && deviceMem > 0 && deviceMem <= 3;

  if (isSoftwareGl && tier === "high") {
    tier = "medium";
  } else if (settings.autoAdaptMobile && isMobileViewport) {
    if (isLowRamDevice) {
      tier = "low";
    } else if (tier === "high") {
      tier = "medium";
    }
  }

  const fx = settings.effects;
  if (tier === "low") {
    return {
      tier: "low",
      pixelRatioCap: 1,
      orbitalParticleCount: 48,
      ambientParticleCount: 36,
      particleTrailSegments: 2,
      energyStreamCount: 2,
      ringSegments: 48,
      arcSegments: 24,
      enablePlasmaShader: true,
      enableLightning: fx.lightningWaves,
      enableWingsGlow: fx.energyWings,
      enableScanSweep: fx.scanSweep,
      enableParticles: fx.particles,
      enableOrbitalRings: fx.orbitalRings,
      enableFacialExpressions: fx.facialExpressions,
    };
  }
  if (tier === "medium") {
    return {
      tier: "medium",
      pixelRatioCap: isSoftwareGl ? 1 : 1.5,
      orbitalParticleCount: 96,
      ambientParticleCount: 64,
      particleTrailSegments: 4,
      energyStreamCount: 4,
      ringSegments: 72,
      arcSegments: 36,
      enablePlasmaShader: true,
      enableLightning: fx.lightningWaves,
      enableWingsGlow: fx.energyWings,
      enableScanSweep: fx.scanSweep,
      enableParticles: fx.particles,
      enableOrbitalRings: fx.orbitalRings,
      enableFacialExpressions: fx.facialExpressions,
    };
  }
  return {
    tier: "high",
    pixelRatioCap: isSoftwareGl ? 1 : 2,
    orbitalParticleCount: 160,
    ambientParticleCount: 110,
    particleTrailSegments: 6,
    energyStreamCount: 6,
    ringSegments: 96,
    arcSegments: 48,
    enablePlasmaShader: true,
    enableLightning: fx.lightningWaves,
    enableWingsGlow: fx.energyWings,
    enableScanSweep: fx.scanSweep,
    enableParticles: fx.particles,
    enableOrbitalRings: fx.orbitalRings,
    enableFacialExpressions: fx.facialExpressions,
  };
}

export function mapActivityAndTextToExpression(
  activity: AetherActivityState,
  latestText?: string
): HologramExpression {
  const lower = (latestText ?? "").toLowerCase();

  if (activity === "error") {
    return /\b(sorry|unfortunately|failed|error|cannot|unable)\b/.test(lower) ? "sad" : "confused";
  }
  if (activity === "thinking") return "thinking";
  if (activity === "searching" || activity === "learning") return "curious";
  if (activity === "working") return "serious";
  if (activity === "success") return "excited";
  if (activity === "waking") return "happy";
  if (activity === "sleeping" || activity === "offline") return "normal";

  if (lower) {
    if (/\b(congratulations|awesome|great news|excited|fantastic|amazing|yay|bahut badhiya|shabash)\b/.test(lower)) {
      return "excited";
    }
    if (/\b(sorry|apologize|unfortunately|sadly|maaf|dukh)\b/.test(lower)) {
      return "sad";
    }
    if (/\b(warning|critical|important|strictly|security|alert|dhyaan)\b/.test(lower)) {
      return "serious";
    }
    if (/\b(why|how|interesting|curious|explore|investigate|\?)\b/.test(lower) && activity === "listening") {
      return "curious";
    }
    if (/\b(happy to help|glad|welcome|namaste|hello|hi!|my name is aeris|mera naam aeris)\b/.test(lower)) {
      return "happy";
    }
  }

  return activity === "listening" ? "curious" : "normal";
}

export function getCoreOrbStateParams(
  activity: AetherActivityState,
  speechAmp = 0,
  out?: CoreOrbStateParams
): CoreOrbStateParams {
  const amp = Math.max(0, Math.min(1, speechAmp));
  const target: CoreOrbStateParams = out ?? {
    primaryHex: 0x38bdf8,
    secondaryHex: 0xe0f2fe,
    abyssColorHex: 0x020818,
    pulseSpeed: 2.2,
    pulseDepth: 0.05,
    ringSpeedMult: 1.0,
    arcEnergy: 0.014,
    arcSpeed: 3.2,
    shockwaveRate: 0.25,
    scaleBias: 1.0,
    particleRiseSpeed: 0.22,
    coreOpacity: 0.92,
    fresnelPower: 2.4,
  };

  switch (activity) {
    case "listening":
      target.primaryHex = 0x22d3ee;
      target.secondaryHex = 0x67e8f9;
      target.abyssColorHex = 0x020b1c;
      target.pulseSpeed = 3.6;
      target.pulseDepth = 0.08 + amp * 0.14;
      target.ringSpeedMult = 1.55;
      target.arcEnergy = 0.028 + amp * 0.03;
      target.arcSpeed = 5.5;
      target.shockwaveRate = 0.55;
      target.scaleBias = 1.04 + amp * 0.08;
      target.particleRiseSpeed = 0.34;
      target.coreOpacity = 0.96;
      target.fresnelPower = 2.1;
      break;
    case "thinking":
      target.primaryHex = 0x818cf8;
      target.secondaryHex = 0x38bdf8;
      target.abyssColorHex = 0x07061f;
      target.pulseSpeed = 4.8;
      target.pulseDepth = 0.09;
      target.ringSpeedMult = 2.35;
      target.arcEnergy = 0.044;
      target.arcSpeed = 8.5;
      target.shockwaveRate = 0.85;
      target.scaleBias = 1.03;
      target.particleRiseSpeed = 0.45;
      target.coreOpacity = 0.98;
      target.fresnelPower = 1.9;
      break;
    case "speaking":
      target.primaryHex = 0x7dd3fc;
      target.secondaryHex = 0xe0f2fe;
      target.abyssColorHex = 0x031128;
      target.pulseSpeed = 5.8;
      target.pulseDepth = 0.07 + amp * 0.24;
      target.ringSpeedMult = 1.85 + amp * 0.9;
      target.arcEnergy = 0.032 + amp * 0.052;
      target.arcSpeed = 7.2 + amp * 5.0;
      target.shockwaveRate = 0.95 + amp * 0.65;
      target.scaleBias = 1.05 + amp * 0.14;
      target.particleRiseSpeed = 0.48 + amp * 0.35;
      target.coreOpacity = 1.0;
      target.fresnelPower = 1.8;
      break;
    case "searching":
      target.primaryHex = 0x60a5fa;
      target.secondaryHex = 0x34d399;
      target.abyssColorHex = 0x021220;
      target.pulseSpeed = 4.4;
      target.pulseDepth = 0.075;
      target.ringSpeedMult = 2.1;
      target.arcEnergy = 0.036;
      target.arcSpeed = 7.0;
      target.shockwaveRate = 0.75;
      target.scaleBias = 1.02;
      target.particleRiseSpeed = 0.52;
      target.coreOpacity = 0.96;
      target.fresnelPower = 2.0;
      break;
    case "learning":
      target.primaryHex = 0xa78bfa;
      target.secondaryHex = 0x2dd4bf;
      target.abyssColorHex = 0x080720;
      target.pulseSpeed = 3.9;
      target.pulseDepth = 0.085;
      target.ringSpeedMult = 1.9;
      target.arcEnergy = 0.034;
      target.arcSpeed = 6.4;
      target.shockwaveRate = 0.68;
      target.scaleBias = 1.04;
      target.particleRiseSpeed = 0.58;
      target.coreOpacity = 0.97;
      target.fresnelPower = 2.0;
      break;
    case "working":
      target.primaryHex = 0x0ea5e9;
      target.secondaryHex = 0xa855f7;
      target.abyssColorHex = 0x030921;
      target.pulseSpeed = 5.2;
      target.pulseDepth = 0.09;
      target.ringSpeedMult = 2.5;
      target.arcEnergy = 0.042;
      target.arcSpeed = 9.0;
      target.shockwaveRate = 0.9;
      target.scaleBias = 1.05;
      target.particleRiseSpeed = 0.62;
      target.coreOpacity = 0.98;
      target.fresnelPower = 1.85;
      break;
    case "success":
      target.primaryHex = 0x34d399;
      target.secondaryHex = 0xbae6fd;
      target.abyssColorHex = 0x02161b;
      target.pulseSpeed = 4.5;
      target.pulseDepth = 0.13;
      target.ringSpeedMult = 1.75;
      target.arcEnergy = 0.03;
      target.arcSpeed = 6.0;
      target.shockwaveRate = 1.35;
      target.scaleBias = 1.09;
      target.particleRiseSpeed = 0.72;
      target.coreOpacity = 1.0;
      target.fresnelPower = 1.7;
      break;
    case "error":
      target.primaryHex = 0xf59e0b;
      target.secondaryHex = 0xf43f5e;
      target.abyssColorHex = 0x1a060a;
      target.pulseSpeed = 7.5;
      target.pulseDepth = 0.12;
      target.ringSpeedMult = 1.4;
      target.arcEnergy = 0.055;
      target.arcSpeed = 11.0;
      target.shockwaveRate = 1.2;
      target.scaleBias = 0.99;
      target.particleRiseSpeed = 0.25;
      target.coreOpacity = 0.95;
      target.fresnelPower = 1.9;
      break;
    case "sleeping":
      target.primaryHex = 0x1e3a8a;
      target.secondaryHex = 0x334155;
      target.abyssColorHex = 0x01030a;
      target.pulseSpeed = 0.9;
      target.pulseDepth = 0.025;
      target.ringSpeedMult = 0.22;
      target.arcEnergy = 0.004;
      target.arcSpeed = 1.2;
      target.shockwaveRate = 0.0;
      target.scaleBias = 0.88;
      target.particleRiseSpeed = 0.06;
      target.coreOpacity = 0.56;
      target.fresnelPower = 3.1;
      break;
    case "waking":
      target.primaryHex = 0x7dd3fc;
      target.secondaryHex = 0xffffff;
      target.abyssColorHex = 0x03122a;
      target.pulseSpeed = 4.8;
      target.pulseDepth = 0.15;
      target.ringSpeedMult = 2.2;
      target.arcEnergy = 0.048;
      target.arcSpeed = 8.0;
      target.shockwaveRate = 1.5;
      target.scaleBias = 1.1;
      target.particleRiseSpeed = 0.8;
      target.coreOpacity = 1.0;
      target.fresnelPower = 1.65;
      break;
    case "offline":
      target.primaryHex = 0x475569;
      target.secondaryHex = 0x334155;
      target.abyssColorHex = 0x020409;
      target.pulseSpeed = 1.0;
      target.pulseDepth = 0.02;
      target.ringSpeedMult = 0.28;
      target.arcEnergy = 0.005;
      target.arcSpeed = 1.4;
      target.shockwaveRate = 0.0;
      target.scaleBias = 0.9;
      target.particleRiseSpeed = 0.08;
      target.coreOpacity = 0.62;
      target.fresnelPower = 2.9;
      break;
    case "idle":
    default:
      target.primaryHex = 0x38bdf8;
      target.secondaryHex = 0xe0f2fe;
      target.abyssColorHex = 0x02091b;
      target.pulseSpeed = 2.2;
      target.pulseDepth = 0.05;
      target.ringSpeedMult = 1.0;
      target.arcEnergy = 0.015;
      target.arcSpeed = 3.4;
      target.shockwaveRate = 0.25;
      target.scaleBias = 1.0;
      target.particleRiseSpeed = 0.22;
      target.coreOpacity = 0.94;
      target.fresnelPower = 2.35;
      break;
  }

  return target;
}

export function getHologramStateParams(
  activity: AetherActivityState,
  expression: HologramExpression,
  speechAmp = 0,
  out?: HologramStateParams
): HologramStateParams {
  const amp = Math.max(0, Math.min(1, speechAmp));

  let hoverSpeed = 1.45;
  let hoverAmp = 0.032;
  let swayAmp = 0.018;
  let headTiltX = 0;
  let headTiltY = 0;
  let headTiltZ = 0;
  let wingSpread = 0.04;
  let wingFlutter = 0.06;
  let gestureEnergy = 0.22;
  let scanSpeed = 1.0;
  let glowOpacity = 0.92;

  switch (activity) {
    case "listening":
      hoverSpeed = 1.75;
      hoverAmp = 0.038;
      headTiltX = 0.045;
      headTiltZ = 0.08;
      wingSpread = 0.1;
      gestureEnergy = 0.45;
      scanSpeed = 1.35;
      break;
    case "thinking":
      hoverSpeed = 1.25;
      headTiltX = -0.065;
      headTiltY = 0.08;
      headTiltZ = -0.06;
      wingSpread = 0.07;
      wingFlutter = 0.08;
      gestureEnergy = 0.35;
      scanSpeed = 1.65;
      break;
    case "speaking":
      hoverSpeed = 1.85;
      hoverAmp = 0.036 + amp * 0.02;
      headTiltX = -0.025 - amp * 0.045;
      wingSpread = 0.08 + amp * 0.1;
      wingFlutter = 0.09 + amp * 0.11;
      gestureEnergy = 0.65 + amp * 0.35;
      scanSpeed = 1.7;
      break;
    case "searching":
      hoverSpeed = 2.0;
      headTiltY = 0.12;
      wingSpread = 0.11;
      gestureEnergy = 0.55;
      scanSpeed = 2.1;
      break;
    case "learning":
      hoverSpeed = 1.6;
      headTiltX = -0.035;
      headTiltZ = 0.045;
      wingSpread = 0.12;
      wingFlutter = 0.1;
      gestureEnergy = 0.5;
      scanSpeed = 1.85;
      break;
    case "working":
      hoverSpeed = 2.1;
      headTiltX = 0.03;
      wingSpread = 0.13;
      wingFlutter = 0.11;
      gestureEnergy = 0.72;
      scanSpeed = 2.25;
      break;
    case "success":
      hoverSpeed = 2.2;
      hoverAmp = 0.05;
      headTiltX = -0.04;
      wingSpread = 0.2;
      wingFlutter = 0.14;
      gestureEnergy = 0.85;
      scanSpeed = 1.9;
      glowOpacity = 1.0;
      break;
    case "error":
      hoverSpeed = 2.4;
      headTiltZ = -0.07;
      wingSpread = -0.02;
      gestureEnergy = 0.4;
      scanSpeed = 1.4;
      break;
    case "sleeping":
      hoverSpeed = 0.65;
      hoverAmp = 0.014;
      swayAmp = 0.005;
      headTiltX = 0.14;
      wingSpread = -0.09;
      wingFlutter = 0.02;
      gestureEnergy = 0.05;
      scanSpeed = 0.3;
      glowOpacity = 0.54;
      break;
    case "waking":
      hoverSpeed = 2.0;
      hoverAmp = 0.055;
      headTiltX = -0.05;
      wingSpread = 0.18;
      wingFlutter = 0.15;
      gestureEnergy = 0.8;
      scanSpeed = 2.0;
      glowOpacity = 1.0;
      break;
    case "offline":
      hoverSpeed = 0.75;
      hoverAmp = 0.016;
      headTiltX = 0.1;
      wingSpread = -0.07;
      wingFlutter = 0.025;
      gestureEnergy = 0.08;
      scanSpeed = 0.35;
      glowOpacity = 0.58;
      break;
    case "idle":
    default:
      break;
  }

  let browOffsetY = 0;
  let browTilt = 0;
  let mouthSmile = 0.1;
  let mouthWidth = 1.0;
  let eyeScaleY = 1.25;

  switch (expression) {
    case "happy":
      browOffsetY = 0.007;
      browTilt = -0.04;
      mouthSmile = 0.55;
      mouthWidth = 1.14;
      eyeScaleY = 1.18;
      break;
    case "excited":
      browOffsetY = 0.011;
      browTilt = -0.06;
      mouthSmile = 0.82;
      mouthWidth = 1.22;
      eyeScaleY = 1.38;
      break;
    case "thinking":
      browOffsetY = -0.002;
      browTilt = 0.11;
      mouthSmile = -0.08;
      mouthWidth = 0.88;
      eyeScaleY = 1.1;
      break;
    case "curious":
      browOffsetY = 0.009;
      browTilt = 0.06;
      mouthSmile = 0.18;
      mouthWidth = 0.94;
      eyeScaleY = 1.34;
      break;
    case "serious":
      browOffsetY = -0.005;
      browTilt = 0.14;
      mouthSmile = -0.16;
      mouthWidth = 0.96;
      eyeScaleY = 1.02;
      break;
    case "confused":
      browOffsetY = 0.003;
      browTilt = 0.17;
      mouthSmile = -0.22;
      mouthWidth = 0.86;
      eyeScaleY = 1.22;
      break;
    case "sad":
      browOffsetY = -0.004;
      browTilt = -0.14;
      mouthSmile = -0.42;
      mouthWidth = 0.92;
      eyeScaleY = 0.95;
      break;
    case "normal":
    default:
      break;
  }

  if (out) {
    out.hoverSpeed = hoverSpeed;
    out.hoverAmp = hoverAmp;
    out.swayAmp = swayAmp;
    out.headTiltX = headTiltX;
    out.headTiltY = headTiltY;
    out.headTiltZ = headTiltZ;
    out.wingSpread = wingSpread;
    out.wingFlutter = wingFlutter;
    out.gestureEnergy = gestureEnergy;
    out.scanSpeed = scanSpeed;
    out.browOffsetY = browOffsetY;
    out.browTilt = browTilt;
    out.mouthSmile = mouthSmile;
    out.mouthWidth = mouthWidth;
    out.eyeScaleY = eyeScaleY;
    out.glowOpacity = glowOpacity;
    return out;
  }

  return {
    hoverSpeed,
    hoverAmp,
    swayAmp,
    headTiltX,
    headTiltY,
    headTiltZ,
    wingSpread,
    wingFlutter,
    gestureEnergy,
    scanSpeed,
    browOffsetY,
    browTilt,
    mouthSmile,
    mouthWidth,
    eyeScaleY,
    glowOpacity,
  };
}
