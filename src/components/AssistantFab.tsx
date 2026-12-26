/**
 * AI 智能助手 —— 全局悬浮入口
 * 出现在每一页右下角，点击展开对话面板（复用 AssistantChat，会话与专属页共享）。
 * 面板顶部根据当前路由给出针对性的操作提示，必要时引导用户完成当前页任务。
 */
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Tag } from 'tdesign-react';
import { Sparkles, X, Settings as SettingsIcon } from 'lucide-react';
import { AssistantChat } from './AssistantChat';
import { useAssistant } from '../store/AssistantContext';

interface PageTip {
  text: string;
  ask?: string;
}

function usePageTip(pathname: string): PageTip {
  if (pathname === '/' || pathname === '/businesses')
    return {
      text: '在「业务库」新建业务：两步录入关键信息即可自动生成初步测算；点击卡片进入项目详情继续微调。',
      ask: '新建业务后，初步测算会包含哪些指标？',
    };
  if (pathname.startsWith('/biz')) {
    if (pathname.includes('tab=route'))
      return {
        text: '在「路线规划」粘贴起终点，系统会自动获取高德货车实际里程与收费并回填测算。',
        ask: '路线规划后运距和过路费会怎么变？',
      };
    if (pathname.includes('tab=dynamic'))
      return {
        text: '在「动态盈利模型」拖动运单价 / 能源价，可直观看到盈利临界点与安全边际。',
        ask: '哪个参数对利润最敏感？',
      };
    return {
      text: '在「测算工作台」逐项核对运距、运价、能源与过路费，右侧实时显示月度净利与盈亏临界。',
      ask: '当前方案每月能赚多少？盈利点在哪？',
    };
  }
  if (pathname.startsWith('/assistant'))
    return { text: '这里是 AI 专属对话页，完整历史会一直保留，可随时「新对话」。' };
  if (pathname.startsWith('/settings'))
    return { text: '在「系统设置」配置高德 Key 与默认测算参数，参数会作为新建业务的行业默认值。' };
  if (pathname.startsWith('/compare'))
    return { text: '在「多能源对比」勾选柴油/LNG/氢能/纯电，横向比较成本结构与盈利。' };
  return { text: '我是你的物流测算顾问，随时解答成本、能源对比与参数问题。' };
}

export function AssistantFab() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { send, aiStatus } = useAssistant();
  const tip = usePageTip(location.pathname);

  return (
    <>
      {/* 悬浮球 */}
      <button
        className="ls-fab"
        aria-label={open ? '收起 AI 助手' : '打开 AI 助手'}
        onClick={() => setOpen((v) => !v)}
        style={{
          position: 'fixed',
          right: 24,
          bottom: 24,
          zIndex: 900,
          width: 54,
          height: 54,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          background: 'var(--td-brand-color)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(37,99,235,0.35)',
          transition: 'transform .15s ease, box-shadow .15s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'scale(1.06)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'scale(1)';
        }}
      >
        {open ? <X size={24} /> : <Sparkles size={24} />}
      </button>

      {/* 对话面板 */}
      {open && (
        <div
          className="ls-fab-panel"
          style={{
            position: 'fixed',
            right: 24,
            bottom: 90,
            zIndex: 899,
            width: 380,
            height: 540,
            maxHeight: 'calc(100vh - 120px)',
            borderRadius: 16,
            background: 'var(--td-bg-color-container)',
            border: '1px solid var(--td-component-border)',
            boxShadow: 'var(--td-shadow-3)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            animation: 'fade-in-up .2s ease-out forwards',
          }}
        >
          {/* 顶部标题 + 当前页提示 */}
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--td-component-stroke)',
              background: 'color-mix(in srgb, var(--td-brand-color) 8%, var(--td-bg-color-container))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Sparkles size={16} style={{ color: 'var(--td-brand-color)' }} />
              <span style={{ fontWeight: 700, fontSize: 14 }}>AI 智能助手</span>
              <Tag size="small" theme="default" variant="light" style={{ marginLeft: 4 }}>
                {aiStatus}
              </Tag>
              <button
                onClick={() => navigate('/settings')}
                title="配置 AI 运行模式与云端大模型"
                style={{
                  marginLeft: 'auto',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--td-text-color-secondary)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  padding: 2,
                }}
              >
                <SettingsIcon size={15} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--td-text-color-secondary)', lineHeight: 1.6 }}>
              {tip.text}
            </div>
            {tip.ask && (
              <div
                onClick={() => send(tip.ask!)}
                style={{
                  marginTop: 8,
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--td-brand-color)',
                  background: 'var(--td-brand-color-light)',
                  padding: '5px 10px',
                  borderRadius: 8,
                  display: 'inline-block',
                }}
              >
                💬 {tip.ask}
              </div>
            )}
          </div>

          {/* 对话主体（复用共享会话） */}
          <div style={{ flex: 1, minHeight: 0 }}>
            <AssistantChat compact />
          </div>
        </div>
      )}
    </>
  );
}
