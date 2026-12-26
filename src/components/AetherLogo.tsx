import React, { useId } from "react";
import aerisEmblemUrl from "../assets/images/aeris_emblem_logo_1798254177785.jpg";

interface AetherLogoProps {
  className?: string;
  animated?: boolean;
  title?: string;
}

export const AetherLogo: React.FC<AetherLogoProps> = ({
  className = "h-8 w-8",
  animated = false,
  title = "AETHER",
}) => {
  const uid = useId().replace(/:/g, "");
  const auraId = `aether-aura-${uid}`;
  const ringAId = `aether-ring-a-${uid}`;
  const ringBId = `aether-ring-b-${uid}`;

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
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="30%" stopColor="#BAE6FD" stopOpacity="0.9" />
          <stop offset="65%" stopColor="#0EA5E9" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ringAId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        <linearGradient id={ringBId} x1="56" y1="10" x2="10" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="55%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>

      <circle cx="32" cy="32" r="29" fill={`url(#${auraId})`} />

      <g className={animated ? "origin-center animate-[spin_10s_linear_infinite]" : ""}>
        <circle
          cx="32"
          cy="32"
          r="24"
          stroke={`url(#${ringAId})`}
          strokeWidth="2.1"
          strokeOpacity="0.92"
          strokeDasharray="38 10"
        />
      </g>

      <g className={animated ? "origin-center animate-[spin_14s_linear_infinite_reverse]" : ""}>
        <circle
          cx="32"
          cy="32"
          r="18"
          stroke={`url(#${ringBId})`}
          strokeWidth="1.6"
          strokeOpacity="0.86"
          strokeDasharray="24 8 10 8"
        />
      </g>

      <ellipse
        cx="32"
        cy="32"
        rx="22"
        ry="8.5"
        transform="rotate(-30 32 32)"
        stroke="#BAE6FD"
        strokeWidth="1.4"
        strokeOpacity="0.82"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="22"
        ry="8.5"
        transform="rotate(30 32 32)"
        stroke="#38BDF8"
        strokeWidth="1.4"
        strokeOpacity="0.72"
      />
      <circle cx="32" cy="32" r="7" fill="#FFFFFF" />
      <circle cx="32" cy="32" r="10" stroke="#E0F2FE" strokeWidth="1.2" strokeOpacity="0.78" />
    </svg>
  );
};

export const AerisLogo: React.FC<AetherLogoProps> = ({
  className = "h-8 w-8",
  animated = false,
  title = "AERIS",
}) => {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#030712] ${
        animated ? "shadow-[0_0_16px_rgba(56,189,248,0.42)]" : ""
      } ${className}`}
    >
      <img
        src={aerisEmblemUrl}
        alt={title}
        referrerPolicy="no-referrer"
        draggable={false}
        className="h-full w-full rounded-full object-cover object-center scale-[1.06] select-none"
      />
    </span>
  );
};


