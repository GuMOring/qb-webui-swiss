import React from 'react';
import type { ServerState } from '../../types/qbt';
import { splitSpeed } from '../../utils/format';
import { useWaveformStore } from '../../stores/useQbtStore';
import { TransferWaveform } from '../../components/waveform/TransferWaveform';
import { IconDiagonalDownRight, IconDiagonalUpRight } from '../../components/ui/Icons';

interface TransferOverviewProps {
  serverState: ServerState;
  collapsed: boolean;
  onToggleCollapse: () => void;
  variant: 'desktop' | 'tablet';
}

export const TransferOverview: React.FC<TransferOverviewProps> = ({
  serverState,
  collapsed,
  onToggleCollapse,
  variant,
}) => {
  const source = useWaveformStore((s) => s.source);
  const setSource = useWaveformStore((s) => s.setSource);

  const dl = splitSpeed(serverState.dl_info_speed);
  const up = splitSpeed(serverState.up_info_speed);

  const toggleSource = (target: 'dl' | 'up') => {
    setSource(source === target ? 'both' : target);
  };

  if (collapsed) {
    return (
      <section className="w-full bg-[var(--color-background)]" aria-label="实时传输摘要">
        <div className="page-shell">
          <div className="h-14 border-b border-[var(--color-border)] flex items-center justify-between gap-6">
            <div className="flex items-center gap-8 tabular-nums-strict">
              <button
                type="button"
                onClick={() => toggleSource('dl')}
                aria-pressed={source === 'dl'}
                title={source === 'dl' ? '点击恢复下载与上传双轨波形' : '点击仅查看下载波形'}
                className="inline-flex items-baseline gap-2 cursor-pointer"
              >
                <IconDiagonalDownRight size={18} className="text-[var(--color-accent)] self-center" />
                <span className="font-display font-extrabold text-[24px] leading-none text-[var(--color-text-primary)]">
                  {dl.value}
                </span>
                <span className="text-[13px] font-bold text-[var(--color-text-secondary)]">
                  {dl.unit}
                </span>
              </button>

              <span className="h-5 w-px bg-[var(--color-border)]" aria-hidden="true" />

              <button
                type="button"
                onClick={() => toggleSource('up')}
                aria-pressed={source === 'up'}
                title={source === 'up' ? '点击恢复下载与上传双轨波形' : '点击仅查看上传波形'}
                className="inline-flex items-baseline gap-2 cursor-pointer"
              >
                <IconDiagonalUpRight
                  size={18}
                  className="self-center text-[var(--color-text-primary)]"
                />
                <span className="font-display font-extrabold text-[24px] leading-none text-[var(--color-text-primary)]">
                  {up.value}
                </span>
                <span className="text-[13px] font-bold text-[var(--color-text-secondary)]">
                  {up.unit}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleCollapse}
              className="text-[13px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              展开波形
            </button>
          </div>
        </div>
      </section>
    );
  }

  const waveHeight = variant === 'tablet' ? 142 : 182;

  return (
    <section className="w-full bg-[var(--color-background)]" aria-label="实时传输波形与速率">
      <div className="page-shell">
        <div
          className={`grid grid-cols-12 items-stretch ${
            variant === 'tablet' ? 'py-4' : 'py-4 xl:py-5'
          }`}
        >
          {/* Left ~68% (8 cols): Iconic Vermilion Red Vertical-Bar Waveform */}
          <div
            className={`${
              variant === 'tablet' ? 'col-span-7 pr-5' : 'col-span-8 pr-8 xl:pr-10'
            } flex flex-col justify-end`}
          >
            <TransferWaveform height={waveHeight} variant={variant} showTimeLabels />
          </div>

          {/* Right ~32% (4 cols): Stacked Monumental Download & Upload Speed Figures */}
          <div
            className={`${
              variant === 'tablet' ? 'col-span-5 pl-5' : 'col-span-4 pl-6 xl:pl-8'
            } border-l border-[var(--color-border)] flex flex-col justify-center`}
          >
            {/* Download Row (Click to focus Download track / click again to restore dual mirrored view) */}
            <button
              type="button"
              onClick={() => toggleSource('dl')}
              aria-pressed={source === 'dl'}
              title={source === 'dl' ? '点击恢复下载与上传双轨波形' : '点击仅查看下载波形'}
              className={`group relative flex-1 py-2.5 flex items-center justify-between gap-2 text-left border-b border-[var(--color-border)] cursor-pointer transition-opacity ${
                source === 'up' ? 'opacity-45 hover:opacity-100' : ''
              }`}
            >
              <div className="flex items-baseline gap-2.5 xl:gap-3 min-w-0 whitespace-nowrap">
                <IconDiagonalDownRight
                  size={variant === 'tablet' ? 24 : 34}
                  className="self-center text-[var(--color-accent)] transition-colors duration-100"
                />
                <span className="inline-flex items-baseline whitespace-nowrap">
                  <span
                    data-role="speed-hero-dl"
                    className={`text-[var(--color-text-primary)] ${
                      variant === 'tablet' ? 'type-speed-hero-tablet' : 'type-speed-hero-desktop'
                    }`}
                  >
                    {dl.value}
                  </span>
                  <span
                    data-role="speed-unit-dl"
                    className={`ml-[0.26em] text-[var(--color-text-primary)] whitespace-nowrap ${
                      variant === 'tablet' ? 'type-speed-unit-tablet' : 'type-speed-unit-desktop'
                    }`}
                  >
                    {dl.unit}
                  </span>
                </span>
              </div>
              {source === 'dl' && (
                <span
                  className="w-1.5 h-6 bg-[var(--color-accent)] shrink-0"
                  aria-hidden="true"
                />
              )}
            </button>

            {/* Upload Row (Click to focus Upload track / click again to restore dual mirrored view) */}
            <button
              type="button"
              onClick={() => toggleSource('up')}
              aria-pressed={source === 'up'}
              title={source === 'up' ? '点击恢复下载与上传双轨波形' : '点击仅查看上传波形'}
              className={`group relative flex-1 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-opacity ${
                source === 'dl' ? 'opacity-45 hover:opacity-100' : ''
              }`}
            >
              <div className="flex items-baseline gap-2.5 xl:gap-3 min-w-0 whitespace-nowrap">
                <IconDiagonalUpRight
                  size={variant === 'tablet' ? 24 : 34}
                  className="self-center text-[var(--color-text-primary)] transition-colors duration-100"
                />
                <span className="inline-flex items-baseline whitespace-nowrap">
                  <span
                    data-role="speed-hero-up"
                    className={`text-[var(--color-text-primary)] ${
                      variant === 'tablet' ? 'type-speed-hero-tablet' : 'type-speed-hero-desktop'
                    }`}
                  >
                    {up.value}
                  </span>
                  <span
                    data-role="speed-unit-up"
                    className={`ml-[0.26em] text-[var(--color-text-primary)] whitespace-nowrap ${
                      variant === 'tablet' ? 'type-speed-unit-tablet' : 'type-speed-unit-desktop'
                    }`}
                  >
                    {up.unit}
                  </span>
                </span>
              </div>
              {source === 'up' && (
                <span
                  className="w-1.5 h-6 bg-[var(--color-text-primary)] shrink-0"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
