import React, { useEffect, useRef } from 'react';
import type { NavSection } from '../../types/qbt';
import { BrandLogo, IconClose, IconPlus, IconSearch } from '../../components/ui/Icons';

interface DesktopHeaderProps {
  activeSection: NavSection;
  onSelectSection: (s: NavSection) => void;
  searchOpen: boolean;
  searchQuery: string;
  onToggleSearch: () => void;
  onSearchChange: (q: string) => void;
  onOpenAdd: () => void;
  tablet?: boolean;
}

const PRIMARY_NAV: { id: NavSection; label: string }[] = [
  { id: 'torrents', label: '传输' },
  { id: 'rss', label: 'RSS' },
  { id: 'search', label: '搜索' },
  { id: 'settings', label: '设置' },
];

export const DesktopHeader: React.FC<DesktopHeaderProps> = ({
  activeSection,
  onSelectSection,
  searchOpen,
  searchQuery,
  onToggleSearch,
  onSearchChange,
  onOpenAdd,
  tablet = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);

  return (
    <header className="w-full bg-[var(--color-background)] shrink-0 select-none">
      <div className="page-shell">
        <div
          className={`${
            tablet ? 'h-16' : 'h-[68px]'
          } border-b-2 border-[var(--color-border-strong)] flex items-center justify-between gap-4`}
        >
          {/* Left: Vermilion Red Square Logo + Heavy Bold qBittorrent Brand */}
          <button
            type="button"
            onClick={() => onSelectSection('torrents')}
            className="flex items-center gap-3.5 cursor-pointer shrink-0 group"
            title="返回传输列表"
          >
            <BrandLogo size={tablet ? 34 : 42} />
            <span
              data-role="brand"
              className={`text-[var(--color-text-primary)] ${
                tablet ? 'type-brand-tablet' : 'type-brand-desktop'
              }`}
            >
              qBittorrent
            </span>
          </button>

          {/* Center: Clean Editorial Primary Navigation */}
          <nav
            aria-label="主导航"
            className={`flex items-center ${tablet ? 'gap-5' : 'gap-9 xl:gap-11'}`}
          >
            {PRIMARY_NAV.map((item) => {
              const isActive =
                activeSection === item.id ||
                (item.id === 'settings' && activeSection === 'logs');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  data-role="nav-item"
                  className={`relative py-2 cursor-pointer whitespace-nowrap transition-colors duration-100 ${
                    tablet
                      ? isActive
                        ? 'type-nav-tablet-active text-[var(--color-text-primary)]'
                        : 'type-nav-tablet text-[var(--color-text-primary)]/80 hover:text-[var(--color-text-primary)]'
                      : isActive
                        ? 'type-nav-desktop-active text-[var(--color-text-primary)]'
                        : 'type-nav-desktop text-[var(--color-text-primary)]/80 hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--color-accent)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Minimal Search Trigger + Solid Black/Invert Add Torrent Button */}
          <div className="flex items-center gap-3 shrink-0">
            {searchOpen ? (
              <div className="flex items-center border-b-2 border-[var(--color-border-strong)] h-11">
                <IconSearch size={18} className="text-[var(--color-text-secondary)] mr-2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="过滤本地任务…"
                  className={`${
                    tablet ? 'w-28' : 'w-44 xl:w-56'
                  } bg-transparent text-[15px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] outline-none`}
                />
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onToggleSearch();
                  }}
                  aria-label="关闭搜索"
                  className="w-9 h-9 flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  <IconClose size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onToggleSearch}
                aria-label="快速过滤本地任务"
                title="快速过滤本地任务 (/)"
                className="w-11 h-11 flex items-center justify-center text-[var(--color-text-primary)] hover:text-[var(--color-accent)] cursor-pointer transition-colors duration-100"
              >
                <IconSearch size={23} />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAdd}
              className={`${
                tablet ? 'h-10 px-4 text-[14px]' : 'h-11 px-5 text-[15px]'
              } bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-150`}
            >
              <IconPlus size={16} strokeWidth={2.4} />
              <span>添加种子</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
