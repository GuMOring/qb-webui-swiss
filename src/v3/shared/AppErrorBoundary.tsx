import React from 'react';
import { BrandLogo, IconWarningTriangle } from '../../components/ui/Icons';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '界面渲染出现未预期异常',
    };
  }

  componentDidCatch(error: Error) {
    // Keep error diagnostics visible in console without crashing the root tree
    console.error('[qBittorrent Swiss WebUI ErrorBoundary]', error);
  }

  handleRecover = () => {
    try {
      const pathname = window.location.pathname || '/';
      const params = new URLSearchParams(window.location.search || '');
      params.delete('detail');
      params.delete('tab');
      params.delete('modal');
      const qs = params.toString();
      window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
    } catch {
      // ignore
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh-app w-full bg-[var(--color-background)] text-[var(--color-text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-[460px] border-2 border-[var(--color-border-strong)] bg-[var(--color-surface)] p-7 space-y-5">
          <div className="flex items-center gap-3">
            <BrandLogo size={34} />
            <span className="font-display font-extrabold text-[22px] tracking-[-0.03em]">
              qBittorrent
            </span>
          </div>
          <div className="border-t border-[var(--color-border)] pt-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--color-accent-text)]">
              <IconWarningTriangle size={16} className="text-[var(--color-accent)]" />
              <span>界面渲染发生异常</span>
            </div>
            <p className="text-[13.5px] text-[var(--color-text-secondary)] leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
          </div>
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleRecover}
              className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-semibold cursor-pointer hover:bg-[var(--color-surface-hover)]"
            >
              返回传输列表
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white text-[14px] font-semibold cursor-pointer transition-colors"
            >
              刷新页面
            </button>
          </div>
        </div>
      </div>
    );
  }
}
