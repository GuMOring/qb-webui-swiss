import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useWaveformStore } from '../../stores/useQbtStore';

interface TransferWaveformProps {
  height: number;
  variant: 'desktop' | 'tablet' | 'mobile';
  showTimeLabels?: boolean;
}

function sampleSeries(series: number[], count: number): number[] {
  const sampled: number[] = [];
  if (series.length === 0) {
    return new Array(count).fill(0);
  }
  for (let i = 0; i < count; i++) {
    const pos = (i / Math.max(1, count - 1)) * (series.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(series.length - 1, Math.ceil(pos));
    const frac = pos - lo;
    sampled.push(series[lo] * (1 - frac) + series[hi] * frac);
  }
  return sampled;
}

function computeStableCeiling(rawMax: number): number {
  if (rawMax <= 0) return 1;
  if (rawMax < 0.01) return Math.max(0.001, Math.ceil((rawMax * 1.15) / 0.001) * 0.001);
  if (rawMax < 0.1) return Math.ceil((rawMax * 1.15) / 0.01) * 0.01;
  if (rawMax < 0.5) return Math.max(0.1, Math.ceil((rawMax * 1.15) / 0.1) * 0.1);
  if (rawMax < 5) return Math.ceil((rawMax * 1.12) / 1) * 1;
  if (rawMax < 20) return Math.ceil((rawMax * 1.1) / 5) * 5;
  return Math.ceil((rawMax * 1.06) / 10) * 10;
}

/**
 * Pure SVG Swiss Editorial Vertical-Bar Waveform:
 * - Default `'both'` mode renders a mirrored dual-track waveform around a 1px horizontal center axis:
 *   upper Vermilion Red bars growing upward for Download, lower Ink Primary bars growing downward for Upload,
 *   each track independently auto-scaled so low-rate seeding remains legible alongside high-rate downloads.
 * - Focused `'dl'` or `'up'` mode expands the selected track to full height from the bottom baseline.
 * - Zero gradients, zero gridlines, zero area fills, zero shadows, zero third-party chart chrome.
 * - Isolates re-renders strictly inside useWaveformStore.
 */
export const TransferWaveform: React.FC<TransferWaveformProps> = ({
  height,
  variant,
  showTimeLabels = true,
}) => {
  const dlHistory = useWaveformStore((s) => s.dlHistory);
  const upHistory = useWaveformStore((s) => s.upHistory);
  const source = useWaveformStore((s) => s.source);
  const setSource = useWaveformStore((s) => s.setSource);
  const idleMode = useWaveformStore((s) => s.idleMode);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(
    variant === 'mobile' ? 358 : variant === 'tablet' ? 520 : 880,
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const nextW = Math.floor(el.getBoundingClientRect().width);
      if (nextW > 40) setWidth(nextW);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    const pitch = variant === 'mobile' ? 4.5 : variant === 'tablet' ? 5.5 : 7.0;
    const barW = variant === 'mobile' ? 2.4 : variant === 'tablet' ? 3.0 : 3.8;
    const minBars = variant === 'mobile' ? 62 : variant === 'tablet' ? 80 : 104;
    const maxBars = variant === 'mobile' ? 100 : variant === 'tablet' ? 120 : 168;
    const count = Math.max(minBars, Math.min(maxBars, Math.floor(width / pitch)));

    const totalBarsW = count * barW;
    const gap = count > 1 ? (width - totalBarsW) / (count - 1) : 0;

    if (source === 'both') {
      const dlSampled = sampleSeries(dlHistory, count);
      const upSampled = sampleSeries(upHistory, count);
      const dlMax = Math.max(...dlSampled, 0);
      const upMax = Math.max(...upSampled, 0);
      const dlCeiling = computeStableCeiling(dlMax);
      const upCeiling = computeStableCeiling(upMax);
      const dlIdle = idleMode || dlMax <= 0;
      const upIdle = idleMode || upMax <= 0;

      const axisY = Math.floor(height / 2);
      // 1px crisp center hairline spans [axisY, axisY + 1]; leave exact 1px gap above & below
      const upperBaseY = axisY - 1;
      const lowerBaseY = axisY + 2;
      const upperMaxH = Math.max(6, upperBaseY - 2);
      const lowerMaxH = Math.max(6, height - lowerBaseY - 2);

      const dlBars = dlSampled.map((val, idx) => {
        const x = idx * (barW + gap);
        const isZero = dlIdle || val <= 0;
        const h = isZero ? 2 : Math.max(3, (val / dlCeiling) * upperMaxH);
        return { x, w: barW, h, y: upperBaseY - h, isZero };
      });

      const upBars = upSampled.map((val, idx) => {
        const x = idx * (barW + gap);
        const isZero = upIdle || val <= 0;
        const h = isZero ? 2 : Math.max(3, (val / upCeiling) * lowerMaxH);
        return { x, w: barW, h, y: lowerBaseY, isZero };
      });

      return {
        mode: 'both' as const,
        axisY,
        dlIdle,
        upIdle,
        allIdle: dlIdle && upIdle,
        dlBars,
        upBars,
      };
    }

    const activeSeries = source === 'dl' ? dlHistory : upHistory;
    const sampled = sampleSeries(activeSeries, count);
    const rawMax = Math.max(...sampled, 0);
    const stableMax = computeStableCeiling(rawMax);
    const seriesIdle = idleMode || rawMax <= 0;

    const items = sampled.map((val, idx) => {
      const x = idx * (barW + gap);
      const isZero = seriesIdle || val <= 0;
      const h = isZero ? 2 : Math.max(3, (val / stableMax) * (height - 4));
      return { x, w: barW, h, y: height - h, isZero };
    });

    return {
      mode: source,
      seriesIdle,
      allIdle: seriesIdle,
      items,
    };
  }, [dlHistory, upHistory, source, width, height, variant, idleMode]);

  const ariaLabel =
    layout.allIdle
      ? '当前无实时传输（空闲基线）'
      : source === 'both'
        ? '最近 60 秒实时下载与上传双轨镜像波形图'
        : source === 'dl'
          ? '最近 60 秒实时下载速度波形图'
          : '最近 60 秒实时上传速度波形图';

  return (
    <div className="w-full select-none">
      <div ref={containerRef} className="w-full" style={{ height }}>
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={ariaLabel}
          data-waveform-source={source}
          className="block"
        >
          {layout.mode === 'both' ? (
            <>
              <line
                x1="0"
                y1={layout.axisY + 0.5}
                x2={width}
                y2={layout.axisY + 0.5}
                stroke="var(--color-border)"
                strokeWidth="1"
              />
              <g data-series="dl">
                {layout.dlBars.map((b, idx) => (
                  <rect
                    key={idx}
                    x={b.x.toFixed(2)}
                    y={b.y.toFixed(2)}
                    width={b.w.toFixed(2)}
                    height={b.h.toFixed(2)}
                    fill="var(--color-accent)"
                    opacity={layout.dlIdle ? 0.3 : b.isZero ? 0.22 : 1}
                  />
                ))}
              </g>
              <g data-series="up">
                {layout.upBars.map((b, idx) => (
                  <rect
                    key={idx}
                    x={b.x.toFixed(2)}
                    y={b.y.toFixed(2)}
                    width={b.w.toFixed(2)}
                    height={b.h.toFixed(2)}
                    fill="var(--color-text-primary)"
                    opacity={layout.upIdle ? 0.26 : b.isZero ? 0.2 : 0.88}
                  />
                ))}
              </g>
            </>
          ) : (
            <g data-series={layout.mode}>
              {layout.items.map((b, idx) => (
                <rect
                  key={idx}
                  x={b.x.toFixed(2)}
                  y={b.y.toFixed(2)}
                  width={b.w.toFixed(2)}
                  height={b.h.toFixed(2)}
                  fill={layout.mode === 'dl' ? 'var(--color-accent)' : 'var(--color-text-primary)'}
                  opacity={
                    layout.seriesIdle
                      ? 0.32
                      : b.isZero
                        ? 0.22
                        : layout.mode === 'dl'
                          ? 1
                          : 0.88
                  }
                />
              ))}
            </g>
          )}
        </svg>
      </div>

      {showTimeLabels && (
        <div className="mt-2 flex items-center justify-between gap-4 text-[13px] font-medium text-[var(--color-text-secondary)] tabular-nums-strict">
          <span>−60 s</span>

          <div className="inline-flex items-center gap-3.5 text-[12px]">
            {source === 'both' ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <span className="w-2 h-2 bg-[var(--color-accent)] shrink-0" aria-hidden="true" />
                  <span>下载（上）</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <span className="w-2 h-2 bg-[var(--color-text-primary)] shrink-0" aria-hidden="true" />
                  <span>上传（下）</span>
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-primary)] font-semibold">
                  <span
                    className={`w-2 h-2 shrink-0 ${
                      source === 'dl' ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-text-primary)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{source === 'dl' ? '仅显示下载' : '仅显示上传'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSource('both')}
                  className="text-[var(--color-accent-text)] hover:underline cursor-pointer font-semibold"
                >
                  恢复双轨
                </button>
              </>
            )}
          </div>

          <span>{layout.allIdle ? '空闲 · 现在' : '现在'}</span>
        </div>
      )}
    </div>
  );
};
