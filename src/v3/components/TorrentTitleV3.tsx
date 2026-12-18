import React from 'react';
import type { ParsedTorrentName } from '../../utils/parseTorrentName';

interface TorrentTitleV3Props {
  parsed: ParsedTorrentName;
  size: 'desktop' | 'tablet' | 'mobile' | 'mobile-sm';
  className?: string;
}

/**
 * Structured Editorial Torrent Title (V3.1 Final Plan B):
 * - Automatically distinguishes Chinese-dominant (Noto Sans SC 19px/600) vs English-dominant (Geist 20px/600).
 * - Renders Main Name (600, primary), Release Year (450, 87.5%, muted),
 *   and Season/Episode (500, Geist Mono, muted) purely via scale, weight, and neutral gray — zero badges.
 */
export const TorrentTitleV3: React.FC<TorrentTitleV3Props> = ({
  parsed,
  size,
  className = '',
}) => {
  const langKey = parsed.isCjkPrimary ? 'zh' : 'en';
  const sizeClass =
    size === 'desktop'
      ? `type-title-${langKey}-desktop`
      : size === 'tablet'
        ? `type-title-${langKey}-tablet`
        : size === 'mobile-sm'
          ? `type-title-${langKey}-mobile-sm`
          : `type-title-${langKey}-mobile`;

  const metaCode = [parsed.season, parsed.episode].filter(Boolean).join('');

  return (
    <div
      className={`${sizeClass} text-[var(--color-text-primary)] ${className}`}
      title={parsed.title}
      data-role={parsed.isCjkPrimary ? 'title-zh' : 'title-en'}
    >
      <span>{parsed.mainTitle}</span>
      {metaCode && (
        <>
          <span
            style={{ fontFamily: 'var(--font-ui-en)' }}
            className="text-[var(--color-text-tertiary)] font-normal mx-[0.26em]"
            aria-hidden="true"
          >
            ·
          </span>
          <span className="type-title-meta" data-role="title-meta">
            {metaCode}
          </span>
        </>
      )}
      {parsed.year && (
        <span className="type-title-year ml-[0.35em]" data-role="title-year">
          ({parsed.year})
        </span>
      )}
    </div>
  );
};
