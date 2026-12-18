import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
  strokeWidth?: number;
}

/**
 * Swiss Editorial qBittorrent Brand Logo:
 * - Solid Vermilion Red (#F52A18 light / #FF3B26 dark) rectilinear square
 * - Pure White (#FFFFFF) geometric q|b monogram (180° rotationally symmetric)
 */
export const BrandLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 42,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    className={`shrink-0 block ${className}`}
    aria-hidden="true"
  >
    <rect width="40" height="40" fill="var(--color-accent)" />
    <circle cx="12.5" cy="20" r="6.3" fill="#FFFFFF" />
    <rect x="15.5" y="13.7" width="3.3" height="19.7" fill="#FFFFFF" />
    <circle cx="12.5" cy="20" r="3" fill="var(--color-accent)" />
    <circle cx="27.5" cy="20" r="6.3" fill="#FFFFFF" />
    <rect x="21.2" y="6.6" width="3.3" height="19.7" fill="#FFFFFF" />
    <circle cx="27.5" cy="20" r="3" fill="var(--color-accent)" />
  </svg>
);

/** Bold diagonal down-right arrow (↘) for Download speed hero */
export const IconDiagonalDownRight: React.FC<IconProps> = ({ size = 32, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
  >
    <path
      d="M7 7L24 24M24 10.5V24H10.5"
      stroke="currentColor"
      strokeWidth="3.6"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  </svg>
);

/** Bold diagonal up-right arrow (↗) for Upload speed hero */
export const IconDiagonalUpRight: React.FC<IconProps> = ({ size = 32, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
  >
    <path
      d="M7 25L24 8M10.5 8H24V21.5"
      stroke="currentColor"
      strokeWidth="3.6"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  </svg>
);

/** Crisp vertical downward arrow (↓) for download speed column */
export const IconArrowDown: React.FC<IconProps> = ({ size = 16, className = '', strokeWidth = 2.1 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M8 2.5V13M4 9.2L8 13.2L12 9.2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" strokeLinejoin="miter" />
  </svg>
);

/** Crisp vertical upward arrow (↑) for upload speed column */
export const IconArrowUp: React.FC<IconProps> = ({ size = 16, className = '', strokeWidth = 2.1 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M8 13.5V3M4 6.8L8 2.8L12 6.8" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" strokeLinejoin="miter" />
  </svg>
);

/** Transfer bidirectional arrows (⇅) for Mobile Bottom Nav */
export const IconTransferArrows: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path
      d="M8.5 19V5M4.5 9L8.5 5L12.5 9M15.5 5V19M11.5 15L15.5 19L19.5 15"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  </svg>
);

/** SlidersHorizontal icon matching Reference A & B Filter control */
export const IconSlidersHorizontal: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M3 6H21M3 12H21M3 18H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    <circle cx="9" cy="6" r="2.2" fill="var(--color-background)" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="16" cy="12" r="2.2" fill="var(--color-background)" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="11" cy="18" r="2.2" fill="var(--color-background)" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const IconSearch: React.FC<IconProps> = ({ size = 22, className = '', strokeWidth = 1.9 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth={strokeWidth} />
    <path d="M15.5 15.5L21 21" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" />
  </svg>
);

export const IconPlus: React.FC<IconProps> = ({ size = 18, className = '', strokeWidth = 2.2 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M10 3.5V16.5M3.5 10H16.5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" />
  </svg>
);

export const IconMore: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={`shrink-0 ${className}`} aria-hidden="true">
    <circle cx="5.5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="18.5" cy="12" r="1.8" />
  </svg>
);

export const IconRss: React.FC<IconProps> = ({ size = 22, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <circle cx="6" cy="18" r="2" fill="currentColor" />
    <path d="M4 11A9 9 0 0 1 13 20M4 4A16 16 0 0 1 20 20" stroke="currentColor" strokeWidth="2.1" strokeLinecap="square" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M4 4L16 16M16 4L4 16" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
  </svg>
);

export const IconBack: React.FC<IconProps> = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M16 10H4.5M9.5 4.5L4 10L9.5 15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" />
  </svg>
);

export const IconChevronDown: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M3.5 6L8 10.5L12.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const IconChevronRight: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const IconPlay: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" className={`shrink-0 ${className}`} aria-hidden="true">
    <polygon points="4,2.5 13.5,8 4,13.5" />
  </svg>
);

export const IconStop: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" className={`shrink-0 ${className}`} aria-hidden="true">
    <rect x="3.5" y="3.5" width="9" height="9" />
  </svg>
);

export const IconTrash: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M2.5 4.5H13.5M5.5 4.5V2.5H10.5V4.5M4 4.5V13.5H12V4.5M6.5 7.5V11M9.5 7.5V11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);

export const IconUpload: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M10 15V4M5.5 8.5L10 4L14.5 8.5M3 16.5H17" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
  </svg>
);

export const IconWarningTriangle: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <polygon points="8,1.5 15,14 1,14" fill="currentColor" />
    <rect x="7.2" y="6" width="1.6" height="4.2" fill="var(--color-background)" />
    <rect x="7.2" y="11.3" width="1.6" height="1.5" fill="var(--color-background)" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ size = 13, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M3 8.2L6.5 11.5L13 4.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
  </svg>
);

export const IconSun: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <rect x="5.5" y="5.5" width="5" height="5" fill="currentColor" />
    <path d="M8 1.5V3.5M8 12.5V14.5M1.5 8H3.5M12.5 8H14.5M3.2 3.2L4.6 4.6M11.4 11.4L12.8 12.8M12.8 3.2L11.4 4.6M4.6 11.4L3.2 12.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
  </svg>
);

export const IconMoon: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M12.5 10.2A5.5 5.5 0 0 1 5.8 3.5a5.5 5.5 0 1 0 6.7 6.7Z" />
  </svg>
);

export const IconExpand: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M9.5 2.5H13.5V6.5M6.5 13.5H2.5V9.5M13.5 2.5L9 7M2.5 13.5L7 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M13 8A5 5 0 1 1 11.5 4.4M13 2.5V5.5H10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);
