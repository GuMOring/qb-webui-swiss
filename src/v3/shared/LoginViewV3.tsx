import React, { useEffect, useState } from 'react';
import type { ResolvedTheme } from '../../types/qbt';
import { BrandLogo, IconMoon, IconSun, IconWarningTriangle } from '../../components/ui/Icons';

interface LoginViewV3Props {
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
  onLogin: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  isLiveMode: boolean;
  notice?: string | null;
}

/**
 * Swiss Editorial Login Page:
 * - Connects directly to /api/v2/auth/login (HTTP-Only SID cookie) in live mode.
 * - Clean empty password input in production; static decorative Swiss motif on desktop.
 */
export const LoginViewV3: React.FC<LoginViewV3Props> = ({
  resolvedTheme,
  onToggleTheme,
  onLogin,
  isLiveMode,
  notice = null,
}) => {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState(
    isLiveMode ? '' : import.meta.env.DEV ? '••••••••••••' : '',
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(notice);

  useEffect(() => {
    setError(notice);
  }, [notice]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('请输入管理员用户名。');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await onLogin(username.trim(), password);
      if (!res.ok) {
        setError(res.error || '登录失败，请检查凭据。');
      }
    } catch {
      setError('无法连接到 qBittorrent 服务，请确认服务正常运行。');
    } finally {
      setSubmitting(false);
    }
  };

  const staticGraphicBars = [18, 28, 42, 60, 82, 100, 82, 60, 42, 28, 18, 30, 50, 74, 50, 30, 18];
  const hostDisplay = typeof window !== 'undefined' ? window.location.host : 'LOCALHOST';

  return (
    <div className="min-h-dvh-app w-full bg-[var(--color-background)] text-[var(--color-text-primary)] flex flex-col">
      {/* Top Minimal Bar */}
      <header className="w-full shrink-0 safe-top">
        <div className="page-shell">
          <div className="h-16 md:h-[68px] border-b-2 border-[var(--color-border-strong)] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <BrandLogo size={34} />
              <span className="type-brand-desktop text-[26px] md:text-[34px]">
                qBittorrent
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="h-10 px-3.5 border border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              {resolvedTheme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
              <span>{resolvedTheme === 'light' ? '深色' : '浅色'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Asymmetric Split */}
      <main className="flex-1 flex items-center">
        <div className="page-shell py-10 md:py-16">
          <div className="grid grid-cols-12 gap-y-10 md:gap-x-12 items-center">
            {/* Left 7 cols (Desktop): Swiss Editorial Brand Composition + Static Geometric Motif */}
            <section className="hidden lg:flex lg:col-span-7 flex-col justify-between pr-8 border-r border-[var(--color-border)] py-6">
              <div>
                <div className="text-[13px] font-semibold text-[var(--color-text-tertiary)] tracking-wide">
                  SWISS EDITORIAL INTERFACE · WEB API v2
                </div>
                <h1 className="font-display font-black text-[64px] xl:text-[80px] leading-[0.94] tracking-[-0.045em] mt-4">
                  Precision
                  <br />
                  Transfer
                  <br />
                  Control<span className="text-[var(--color-accent)]">.</span>
                </h1>
                <p className="text-[15px] text-[var(--color-text-secondary)] mt-6 max-w-[44ch] leading-relaxed">
                  面向高效传输与长期保种设计的极简瑞士国际主义 Web 控制台。本地静态托管，兼容严格 CSP 安全策略。
                </p>
              </div>

              <div className="mt-12 pt-8 border-t border-[var(--color-border-subtle)] flex items-end justify-between gap-6">
                <div className="flex items-end gap-2 h-20" aria-hidden="true">
                  {staticGraphicBars.map((h, i) => (
                    <span
                      key={i}
                      className="w-2.5 bg-[var(--color-accent)]"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
                <div className="text-right font-mono-tech text-[12px] text-[var(--color-text-tertiary)]">
                  <div>{hostDisplay.toUpperCase()}</div>
                  <div className="mt-0.5">ALTERNATIVE WEBUI</div>
                </div>
              </div>
            </section>

            {/* Right 5 cols (Desktop) / 12 cols (Mobile): Clean Authentication Form */}
            <section className="col-span-12 lg:col-span-5 lg:pl-4">
              <div className="w-full max-w-[400px] mx-auto lg:mx-0">
                <h2 className="font-display font-extrabold text-[32px] md:text-[38px] leading-none tracking-[-0.035em]">
                  登录
                </h2>
                <p className="text-[14px] text-[var(--color-text-secondary)] mt-2.5">
                  输入 qBittorrent WebUI 凭据以管理传输队列。
                </p>

                <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                  <div>
                    <label
                      htmlFor="v3-login-user"
                      className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-2"
                    >
                      用户名
                    </label>
                    <input
                      id="v3-login-user"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      disabled={submitting}
                      className="w-full h-12 px-4 bg-[var(--color-surface)] text-[var(--color-text-primary)] border border-[var(--color-border-strong)] focus:border-[var(--color-accent)] text-[15px] outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="v3-login-pass"
                      className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-2"
                    >
                      密码
                    </label>
                    <input
                      id="v3-login-pass"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      disabled={submitting}
                      placeholder={isLiveMode ? '请输入 WebUI 密码' : ''}
                      className="w-full h-12 px-4 bg-[var(--color-surface)] text-[var(--color-text-primary)] border border-[var(--color-border-strong)] focus:border-[var(--color-accent)] text-[15px] outline-none"
                    />
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 py-2 text-[13px] font-semibold text-[var(--color-accent-text)]"
                    >
                      <IconWarningTriangle size={14} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-12 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white disabled:opacity-50 font-semibold text-[15px] cursor-pointer transition-colors duration-150"
                  >
                    {submitting ? '正在验证…' : '登录工作台'}
                  </button>
                </form>

                <div className="mt-8 pt-4 border-t border-[var(--color-border-subtle)] flex items-center justify-between text-[12px] text-[var(--color-text-tertiary)]">
                  <span className="font-mono-tech">HTTP-ONLY SID</span>
                  <span>{isLiveMode ? '同源直连模式' : 'Mock 演示模式'}</span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};
