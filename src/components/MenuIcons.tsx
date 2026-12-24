import React from "react";

interface IconProps {
  className?: string;
}

const baseProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Clean rounded camera icon (reference: Screenshot 2) */
export const CameraMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.35a1.5 1.5 0 0 0 1.2-.6l.65-.85A1.5 1.5 0 0 1 10.9 4h2.2a1.5 1.5 0 0 1 1.2.55l.65.85a1.5 1.5 0 0 0 1.2.6h1.35A2.5 2.5 0 0 1 20 8.5v8.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17V8.5Z" />
    <circle cx="12" cy="12.5" r="3.25" />
    <circle cx="16.8" cy="9.2" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

/** Clean rounded photo gallery icon (reference: Screenshot 2) */
export const PhotosMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <rect x="3.5" y="4" width="17" height="16" rx="3" />
    <circle cx="9" cy="9.2" r="1.5" />
    <path d="m4.5 17.2 4.6-4.6a1.5 1.5 0 0 1 2.12 0l2.18 2.18a1.2 1.2 0 0 0 1.7 0l1.15-1.15a1.4 1.4 0 0 1 1.98 0L20 15.4" />
  </svg>
);

/** Clean rounded paperclip files icon (reference: Screenshot 2) */
export const FilesMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <path d="M16.5 7.5v8.2a4.5 4.5 0 0 1-9 0V6.8a3 3 0 0 1 6 0v8.4a1.5 1.5 0 0 1-3 0V8.2" />
  </svg>
);

/** Clean circular plug connector icon (reference: Screenshot 2) */
export const PluginsMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" />
    <path d="M10.2 8.2v2.4M13.8 8.2v2.4" />
    <path d="M8.6 10.6h6.8v1.6a3.4 3.4 0 0 1-6.8 0v-1.6Z" />
    <path d="M12 15.6v2.1" />
  </svg>
);

/** Clean speedometer / reasoning gauge icon (reference: Screenshot 2 "Think harder") */
export const ThinkGaugeMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M7.6 15.2a5.5 5.5 0 0 1 8.8 0" />
    <path d="m12 13 3.2-3.2" />
    <circle cx="12" cy="13.2" r="1" fill="currentColor" stroke="none" />
  </svg>
);

/** Clean stacked overlapping photos icon (reference: Screenshot 5 "Images") */
export const ImagesStackMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <rect x="8.2" y="3.8" width="11.8" height="11.8" rx="2.6" />
    <path d="M15.8 15.6v2.2a2.4 2.4 0 0 1-2.4 2.4H6.4A2.4 2.4 0 0 1 4 17.8v-7a2.4 2.4 0 0 1 2.4-2.4h1.8" />
    <circle cx="12.2" cy="7.6" r="1.05" />
    <path d="m9.2 13.8 2.4-2.4a1 1 0 0 1 1.4 0l1.4 1.4a1 1 0 0 0 1.4 0l1.6-1.6" />
  </svg>
);

/** Clean tilted books / shelf icon (reference: Screenshot 5 "Library") */
export const LibraryBooksMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <rect x="4.2" y="4.5" width="3.8" height="15" rx="1.2" />
    <rect x="9.6" y="4.5" width="3.8" height="15" rx="1.2" />
    <path d="M15.3 5.2a1.2 1.2 0 0 1 1.48-.84l1.36.36a1.2 1.2 0 0 1 .85 1.47l-2.66 12.1a1.2 1.2 0 0 1-1.47.9l-1.36-.3a1.2 1.2 0 0 1-.91-1.45l2.71-12.24Z" />
  </svg>
);

/** Clean rounded folder icon (reference: Screenshot 5 "Projects") */
export const ProjectFolderMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <path d="M3.8 8.2A2.4 2.4 0 0 1 6.2 5.8h3.4a2 2 0 0 1 1.45.62l1.1 1.18a1.5 1.5 0 0 0 1.1.48h4.55a2.4 2.4 0 0 1 2.4 2.4v7.1a2.4 2.4 0 0 1-2.4 2.4H6.2a2.4 2.4 0 0 1-2.4-2.4V8.2Z" />
  </svg>
);

/** Clean explore 4-shape grid with diamond icon (reference: Screenshot 5 "Explore") */
export const ExploreGridMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" />
    <rect x="14.2" y="4.2" width="5.8" height="5.8" rx="1.5" transform="rotate(45 17.1 7.1)" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" />
  </svg>
);

/** Clean remote monitor + node dots icon (reference: Screenshot 5 "Remote") */
export const ScreenNodeMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <rect x="5" y="4.2" width="14" height="9.6" rx="2.4" />
    <path d="M9.2 16.5h5.6" />
    <circle cx="6.2" cy="19.2" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="9.1" cy="19.2" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19.2" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="14.9" cy="19.2" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="17.8" cy="19.2" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

/** Clean refined sparkle canvas icon for Generate Image */
export const GenerateImageMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <rect x="3.5" y="4.5" width="13.5" height="13.5" rx="2.8" />
    <path d="M5.2 15.2 8.4 12a1.2 1.2 0 0 1 1.7 0l2.4 2.4" />
    <path d="M18.2 3.6v4.2M16.1 5.7h4.2" />
    <circle cx="8" cy="9.2" r="1" />
  </svg>
);

/** Clean horizontal sliders icon (reference: Screenshot 5 "Customize") */
export const SlidersNodeMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <path d="M4.5 7.5h4.2M13.3 7.5h6.2" />
    <circle cx="11" cy="7.5" r="2.2" />
    <path d="M4.5 16.5h6.2M15.3 16.5h4.2" />
    <circle cx="13" cy="16.5" r="2.2" />
  </svg>
);

/** Clean minimal globe icon for Web Search */
export const GlobeMenuIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
  <svg {...baseProps} className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.4" />
    <ellipse cx="12" cy="12" rx="3.8" ry="8.4" />
    <path d="M4.2 12h15.6" />
  </svg>
);
