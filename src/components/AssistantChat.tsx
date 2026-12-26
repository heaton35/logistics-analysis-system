/**
 * AI 对话展示组件（无状态呈现，复用 AssistantContext 的共享会话）
 * 同时被「专属对话页」与「右下角悬浮球」使用，保证历史一致。
 */
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Tag, Loading } from 'tdesign-react';
import { SendIcon, StopIcon, RefreshIcon } from 'tdesign-icons-react';
import { Sparkles, Settings as SettingsIcon } from 'lucide-react';
import { useAssistant, SUGGESTIONS } from '../store/AssistantContext';

export function AssistantChat({ compact = false }: { compact?: boolean }) {
  const { messages, input, setInput, busy, send, stop, reset, aiStatus } = useAssistant();
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const bubbleMax = compact ? '88%' : '82%';

  return (
    <div
      className="ls-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: compact ? '100%' : 'calc(100vh - 56px - 44px)',
        border: 'none',
        boxShadow: 'none',
        background: 'transparent',
      }}
    >
      {!compact && (
        <div
          className="ls-card-title"
          style={{ padding: '16px 20px', borderBottom: '1px solid var(--td-component-stroke)' }}
        >
          <span className="bar" />
          <Sparkles style={{ color: 'var(--td-brand-color)' }} />
          AI 智能助手 · 物流运营专家
          <div style={{ flex: 1 }} />
          <Tag size="small" theme="default" variant="light" style={{ marginRight: 4 }}>
            {aiStatus}
          </Tag>
          <Button
            size="small"
            variant="text"
            icon={<SettingsIcon size={15} />}
            onClick={() => navigate('/settings')}
            title="配置 AI 运行模式与云端大模型"
          >
            配置
          </Button>
          <Button size="small" variant="text" icon={<RefreshIcon />} onClick={reset}>
            新对话
          </Button>
        </div>
      )}

      {/* 消息区 */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: compact ? 12 : 20,
          background: 'var(--td-bg-color-page)',
        }}
      >
        {messages.length === 0 ? (
          <div className="ls-empty" style={{ padding: compact ? '20px 8px' : '40px 20px' }}>
            <div style={{ fontSize: 15, marginBottom: 14 }}>
              👋 我是您的物流测算顾问，随时解答成本、能源对比与参数问题
            </div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--td-text-color-placeholder)',
                marginBottom: 14,
              }}
            >
              💡 当前模式：{aiStatus}。可在「系统设置」配置云端大模型 API，调用你自己的模型提升智能度。
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
              {SUGGESTIONS.map((s) => (
                <Tag
                  key={s}
                  style={{ cursor: 'pointer', padding: '8px 14px' }}
                  onClick={() => send(s)}
                >
                  {s}
                </Tag>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
                }}
              >
                <div
                  style={{
                    maxWidth: bubbleMax,
                    padding: '12px 16px',
                    borderRadius: 12,
                    lineHeight: 1.7,
                    whiteSpace: 'pre-wrap',
                    fontSize: compact ? 13.5 : 14,
                    background: m.role === 'user' ? 'var(--td-brand-color)' : 'var(--td-bg-color-container)',
                    color: m.role === 'user' ? '#fff' : 'var(--td-text-color-primary)',
                    border: m.role === 'user' ? 'none' : '1px solid var(--td-component-border)',
                  }}
                >
                  {m.content || (m.pending ? '思考中…' : '')}
                  {m.pending && m.content && <Loading size="small" style={{ marginLeft: 8 }} />}
                  {m.toolCalls && m.toolCalls.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {m.toolCalls.map((t) => (
                        <div
                          key={t.id}
                          style={{
                            fontSize: 12,
                            padding: '6px 10px',
                            borderRadius: 8,
                            background:
                              t.status === 'error'
                                ? 'rgba(213,73,65,0.1)'
                                : 'var(--td-bg-color-secondarycontainer)',
                            color: 'var(--td-text-color-secondary)',
                          }}
                        >
                          🔧 {t.name} ·{' '}
                          {t.status === 'running' ? '执行中…' : t.status === 'error' ? '失败' : '完成'}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 输入区 */}
      <div
        style={{
          padding: compact ? '10px 12px' : '14px 20px',
          borderTop: '1px solid var(--td-component-stroke)',
          display: 'flex',
          gap: 10,
        }}
      >
        <Input
          value={input}
          onChange={(v) => setInput(v as string)}
          placeholder="问点什么：比如「氢能车多久能回本？」"
          onEnter={send}
          style={{ flex: 1 }}
          disabled={busy}
        />
        {busy ? (
          <Button theme="danger" icon={<StopIcon />} onClick={stop}>
            停止
          </Button>
        ) : (
          <Button theme="primary" icon={<SendIcon />} onClick={() => send(input)} disabled={!input.trim()}>
            发送
          </Button>
        )}
      </div>
    </div>
  );
}
