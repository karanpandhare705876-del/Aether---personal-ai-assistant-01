import React, { useId } from "react";

interface AgentCoreIconProps {
  className?: string;
  animated?: boolean;
  title?: string;
}

/**
 * Custom futuristic AI Machine Core emblem used for the Autonomous Coding Agent
 * across Settings and the Chatbot '+' menu. Pure inline SVG — crisp at all DPIs.
 */
export const AgentCoreIcon: React.FC<AgentCoreIconProps> = ({
  className = "h-6 w-6",
  animated = true,
  title = "Autonomous Coding Agent Core",
}) => {
  const uid = useId().replace(/:/g, "");
  const auraId = `ag-aura-${uid}`;
  const frameId = `ag-frame-${uid}`;
  const coreId = `ag-core-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={title}
      className={className}
    >
      <defs>
        <radialGradient id={auraId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="28%" stopColor="#7DD3FC" stopOpacity="0.72" />
          <stop offset="65%" stopColor="#0284C7" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={frameId} x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="45%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <radialGradient id={coreId} cx="46%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="45%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#0284C7" />
        </radialGradient>
      </defs>

      {/* Ambient radial energy halo */}
      <circle cx="32" cy="32" r="30" fill={`url(#${auraId})`} />

      {/* Outer precision hexagonal machine chassis */}
      <path
        d="M32 5 L55 18.2 L55 45.8 L32 59 L9 45.8 L9 18.2 Z"
        fill="#041022"
        fillOpacity="0.78"
        stroke={`url(#${frameId})`}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />

      {/* Inner beveled octagonal ring */}
      <path
        d="M32 11.5 L49.4 21.5 L49.4 42.5 L32 52.5 L14.6 42.5 L14.6 21.5 Z"
        stroke="#38BDF8"
        strokeOpacity="0.38"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Counter-rotating orbital telemetry arcs */}
      <g className={animated ? "aether-logo-spin-slow" : ""} style={{ transformOrigin: "32px 32px" }}>
        <circle
          cx="32"
          cy="32"
          r="19"
          stroke="#7DD3FC"
          strokeWidth="1.6"
          strokeOpacity="0.82"
          strokeDasharray="20 9 7 9"
          strokeLinecap="round"
        />
      </g>

      <g className={animated ? "aether-logo-spin-rev" : ""} style={{ transformOrigin: "32px 32px" }}>
        <circle
          cx="32"
          cy="32"
          r="13.5"
          stroke="#E0F2FE"
          strokeWidth="1.35"
          strokeOpacity="0.8"
          strokeDasharray="14 7"
          strokeLinecap="round"
        />
      </g>

      {/* 6 micro-circuit connector traces + energy nodes */}
      <g stroke="#38BDF8" strokeWidth="1.4" strokeOpacity="0.78" strokeLinecap="round">
        <line x1="32" y1="5" x2="32" y2="12" />
        <line x1="32" y1="52" x2="32" y2="59" />
        <line x1="9" y1="18.2" x2="15" y2="21.7" />
        <line x1="49" y1="42.3" x2="55" y2="45.8" />
        <line x1="55" y1="18.2" x2="49" y2="21.7" />
        <line x1="15" y1="42.3" x2="9" y2="45.8" />
      </g>
      <g fill="#E0F2FE">
        <circle cx="32" cy="5.8" r="1.8" />
        <circle cx="54.2" cy="18.6" r="1.6" />
        <circle cx="54.2" cy="45.4" r="1.6" />
        <circle cx="32" cy="58.2" r="1.8" />
        <circle cx="9.8" cy="45.4" r="1.6" />
        <circle cx="9.8" cy="18.6" r="1.6" />
      </g>

      {/* Central diamond neural processor core */}
      <path
        d="M32 21.5 L42.5 32 L32 42.5 L21.5 32 Z"
        fill="#061D3A"
        stroke="#BAE6FD"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="32" r="5.6" fill={`url(#${coreId})`} />
      <circle cx="30.6" cy="30.4" r="1.8" fill="#FFFFFF" fillOpacity="0.95" />
    </svg>
  );
};
