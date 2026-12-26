/**
 * 全局错误边界 —— 捕获渲染期异常，避免整页白屏
 */
import React from 'react';

interface Props {
  children: React.ReactNode;
}
interface State {
  hasError: boolean;
  msg?: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(err: unknown): State {
    return { hasError: true, msg: err instanceof Error ? err.message : String(err) };
  }

  componentDidCatch(err: unknown, info: unknown) {
    console.error('[ErrorBoundary]', err, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: '60px 20px',
            textAlign: 'center',
            color: 'var(--td-text-color-secondary)',
            minHeight: '60vh',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <div style={{ fontSize: 22, marginBottom: 12 }}>🌫️ 页面出现了一点问题</div>
          <div style={{ fontSize: 13, marginBottom: 20, maxWidth: 480, lineHeight: 1.7 }}>
            {this.state.msg || '渲染时发生未知错误'}
          </div>
          <button
            onClick={() => this.setState({ hasError: false })}
            style={{
              padding: '8px 22px',
              borderRadius: 8,
              border: 'none',
              background: 'var(--td-brand-color)',
              color: '#fff',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            重试
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
