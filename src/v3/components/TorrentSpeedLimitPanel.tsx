import React, { useEffect, useRef, useState } from 'react';
import { MAX_QBT_SPEED_LIMIT_BYTES } from '../../api/qbtClient';
import { formatSpeedLimit } from '../../utils/format';
import { IconArrowDown, IconArrowUp } from '../../components/ui/Icons';

type LimitUnit = 'KiB/s' | 'MiB/s';

const KIB = 1024;
const MIB = 1024 * 1024;
const DECIMAL_RE = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

function bytesToEditableLimit(bytesPerSec: number): { value: string; unit: LimitUnit } {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return { value: '', unit: 'KiB/s' };
  }
  if (bytesPerSec >= MIB) {
    const mib = bytesPerSec / MIB;
    const rounded = Math.round(mib * 100) / 100;
    if (Math.abs(mib - rounded) < 0.0001) {
      return { value: String(rounded), unit: 'MiB/s' };
    }
  }
  const kib = Math.round((bytesPerSec / KIB) * 100) / 100;
  return { value: String(kib), unit: 'KiB/s' };
}

function parseEditableLimitToBytes(
  rawValue: string,
  unit: LimitUnit,
): { ok: true; bytes: number } | { ok: false; error: string } {
  const trimmed = rawValue.trim();
  if (!trimmed) return { ok: true, bytes: 0 };
  if (!DECIMAL_RE.test(trimmed)) {
    return { ok: false, error: '请输入大于或等于 0 的有效数字' };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: '请输入大于或等于 0 的有效数字' };
  }
  if (num === 0) return { ok: true, bytes: 0 };
  const bytes = Math.round(num * (unit === 'MiB/s' ? MIB : KIB));
  if (bytes < 1) {
    return { ok: false, error: '限速过小（至少 1 B/s），如需取消限速请输入 0 或留空' };
  }
  if (bytes > MAX_QBT_SPEED_LIMIT_BYTES) {
    return { ok: false, error: '限速值超出 qBittorrent 支持上限（2047 MiB/s）' };
  }
  return { ok: true, bytes };
}

interface TorrentSpeedLimitPanelProps {
  torrentHash: string;
  dlLimitBytes: number;
  upLimitBytes: number;
  mobile?: boolean;
  onSaveLimits: (limits: { dlLimit?: number; upLimit?: number }) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export const TorrentSpeedLimitPanel: React.FC<TorrentSpeedLimitPanelProps> = ({
  torrentHash,
  dlLimitBytes,
  upLimitBytes,
  mobile = false,
  onSaveLimits,
  onNotify,
}) => {
  const [editing, setEditing] = useState(false);
  const [dlValue, setDlValue] = useState('');
  const [dlUnit, setDlUnit] = useState<LimitUnit>('KiB/s');
  const [dlDirty, setDlDirty] = useState(false);
  const [upValue, setUpValue] = useState('');
  const [upUnit, setUpUnit] = useState<LimitUnit>('KiB/s');
  const [upDirty, setUpDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const saveSeqRef = useRef(0);

  // Invalidate in-flight save callbacks & reset editor cleanly whenever torrentHash changes or unmounts
  useEffect(() => {
    saveSeqRef.current += 1;
    setEditing(false);
    setDlDirty(false);
    setUpDirty(false);
    setError(null);
    setSaving(false);
    savingRef.current = false;
    return () => {
      saveSeqRef.current += 1;
    };
  }, [torrentHash]);

  const openEditor = () => {
    const dlInit = bytesToEditableLimit(dlLimitBytes);
    const upInit = bytesToEditableLimit(upLimitBytes);
    setDlValue(dlInit.value);
    setDlUnit(dlInit.unit);
    setDlDirty(false);
    setUpValue(upInit.value);
    setUpUnit(upInit.unit);
    setUpDirty(false);
    setError(null);
    setEditing(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || saving) return;

    const currentDl = dlLimitBytes > 0 ? Math.round(dlLimitBytes) : 0;
    const currentUp = upLimitBytes > 0 ? Math.round(upLimitBytes) : 0;

    let nextDl: number | undefined;
    if (dlDirty) {
      const parsedDl = parseEditableLimitToBytes(dlValue, dlUnit);
      if (!parsedDl.ok) {
        setError(`下载限速：${parsedDl.error}`);
        return;
      }
      if (parsedDl.bytes !== currentDl) {
        nextDl = parsedDl.bytes;
      }
    }

    let nextUp: number | undefined;
    if (upDirty) {
      const parsedUp = parseEditableLimitToBytes(upValue, upUnit);
      if (!parsedUp.ok) {
        setError(`上传限速：${parsedUp.error}`);
        return;
      }
      if (parsedUp.bytes !== currentUp) {
        nextUp = parsedUp.bytes;
      }
    }

    if (nextDl === undefined && nextUp === undefined) {
      setEditing(false);
      setError(null);
      return;
    }

    const mySeq = ++saveSeqRef.current;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await onSaveLimits({
        dlLimit: nextDl,
        upLimit: nextUp,
      });
      if (saveSeqRef.current !== mySeq) return;
      setEditing(false);
      setDlDirty(false);
      setUpDirty(false);
      onNotify?.('已更新单种子限速');
    } catch (err) {
      if (saveSeqRef.current !== mySeq) return;
      const msg = err instanceof Error ? err.message : '请求异常';
      setError(`保存失败：${msg}`);
      onNotify?.(`修改限速失败：${msg}`);
    } finally {
      if (saveSeqRef.current === mySeq) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  };

  const hasDlLimit = dlLimitBytes > 0;
  const hasUpLimit = upLimitBytes > 0;

  return (
    <div
      data-role="torrent-speed-limit-panel"
      className="pb-5 border-b border-[var(--color-border-subtle)] space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="text-[12px] font-medium text-[var(--color-text-tertiary)]">
          单种子限速
        </div>
        {!editing && (
          <button
            type="button"
            onClick={openEditor}
            className={`${
              mobile ? 'min-h-[36px] px-3 text-[13px]' : 'h-7 px-2.5 text-[12px]'
            } border border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[var(--color-text-primary)] font-semibold cursor-pointer transition-colors`}
          >
            修改限速
          </button>
        )}
      </div>

      {!editing ? (
        <div className="grid grid-cols-2 gap-4 tabular-nums-strict">
          <div className="min-w-0">
            <div className="text-[12px] text-[var(--color-text-tertiary)] flex items-center gap-1">
              <IconArrowDown size={12} className="text-[var(--color-accent)] shrink-0" />
              <span>下载限速</span>
            </div>
            <div
              data-role="torrent-dl-limit"
              className={`mt-1 ${mobile ? 'text-[14.5px]' : 'text-[15px]'} ${
                hasDlLimit
                  ? 'font-bold text-[var(--color-accent-text)]'
                  : 'font-medium text-[var(--color-text-secondary)]'
              }`}
            >
              {formatSpeedLimit(dlLimitBytes)}
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[12px] text-[var(--color-text-tertiary)] flex items-center gap-1">
              <IconArrowUp size={12} className="text-[var(--color-text-primary)] shrink-0" />
              <span>上传限速</span>
            </div>
            <div
              data-role="torrent-up-limit"
              className={`mt-1 ${mobile ? 'text-[14.5px]' : 'text-[15px]'} ${
                hasUpLimit
                  ? 'font-bold text-[var(--color-text-primary)]'
                  : 'font-medium text-[var(--color-text-secondary)]'
              }`}
            >
              {formatSpeedLimit(upLimitBytes)}
            </div>
          </div>
        </div>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="space-y-3 pt-0.5">
          <div className={mobile ? 'space-y-3' : 'grid grid-cols-2 gap-3'}>
            <div>
              <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                下载限速（留空或 0 为不限）
              </label>
              <div className="flex items-stretch">
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="单种子下载限速数值"
                  value={dlValue}
                  disabled={saving}
                  onChange={(e) => {
                    setDlValue(e.target.value);
                    setDlDirty(true);
                    setError(null);
                  }}
                  placeholder="无限制"
                  className={`min-w-0 flex-1 ${
                    mobile ? 'h-11 px-2.5 text-[14px]' : 'h-9 px-2 text-[13px]'
                  } bg-[var(--color-surface)] border border-[var(--color-border-strong)] font-mono-tech tabular-nums-strict outline-none disabled:opacity-50`}
                />
                <select
                  aria-label="下载限速单位"
                  value={dlUnit}
                  disabled={saving}
                  onChange={(e) => {
                    setDlUnit(e.target.value as LimitUnit);
                    setDlDirty(true);
                    setError(null);
                  }}
                  className={`${
                    mobile ? 'h-11 px-2 text-[13px]' : 'h-9 px-1.5 text-[12px]'
                  } bg-[var(--color-surface-secondary)] border border-l-0 border-[var(--color-border-strong)] font-mono-tech outline-none cursor-pointer disabled:opacity-50`}
                >
                  <option value="KiB/s">KiB/s</option>
                  <option value="MiB/s">MiB/s</option>
                </select>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDlValue('');
                    setDlDirty(true);
                    setError(null);
                  }}
                  className={`${
                    mobile ? 'h-11 px-2.5 text-[12.5px]' : 'h-9 px-2 text-[12px]'
                  } border border-l-0 border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0 disabled:opacity-50`}
                >
                  不限
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                上传限速（留空或 0 为不限）
              </label>
              <div className="flex items-stretch">
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="单种子上传限速数值"
                  value={upValue}
                  disabled={saving}
                  onChange={(e) => {
                    setUpValue(e.target.value);
                    setUpDirty(true);
                    setError(null);
                  }}
                  placeholder="无限制"
                  className={`min-w-0 flex-1 ${
                    mobile ? 'h-11 px-2.5 text-[14px]' : 'h-9 px-2 text-[13px]'
                  } bg-[var(--color-surface)] border border-[var(--color-border-strong)] font-mono-tech tabular-nums-strict outline-none disabled:opacity-50`}
                />
                <select
                  aria-label="上传限速单位"
                  value={upUnit}
                  disabled={saving}
                  onChange={(e) => {
                    setUpUnit(e.target.value as LimitUnit);
                    setUpDirty(true);
                    setError(null);
                  }}
                  className={`${
                    mobile ? 'h-11 px-2 text-[13px]' : 'h-9 px-1.5 text-[12px]'
                  } bg-[var(--color-surface-secondary)] border border-l-0 border-[var(--color-border-strong)] font-mono-tech outline-none cursor-pointer disabled:opacity-50`}
                >
                  <option value="KiB/s">KiB/s</option>
                  <option value="MiB/s">MiB/s</option>
                </select>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setUpValue('');
                    setUpDirty(true);
                    setError(null);
                  }}
                  className={`${
                    mobile ? 'h-11 px-2.5 text-[12.5px]' : 'h-9 px-2 text-[12px]'
                  } border border-l-0 border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0 disabled:opacity-50`}
                >
                  不限
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="text-[12.5px] font-medium text-[var(--color-accent-text)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setDlDirty(false);
                setUpDirty(false);
                setError(null);
              }}
              className={`${
                mobile ? 'h-10 px-4 text-[13.5px]' : 'h-8 px-3 text-[12.5px]'
              } border border-[var(--color-border)] hover:border-[var(--color-border-strong)] disabled:opacity-45 cursor-pointer`}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`${
                mobile ? 'h-10 px-4 text-[13.5px]' : 'h-8 px-3.5 text-[12.5px]'
              } bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white disabled:opacity-45 font-semibold cursor-pointer transition-colors`}
            >
              {saving ? '保存中…' : '保存限速'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
