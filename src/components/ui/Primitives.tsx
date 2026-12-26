/**
 * 物流系统通用 UI 原子组件
 */
import React from 'react';
import { Popup } from 'tdesign-react';
import type { EnergyType } from '../../core/types';

const ENERGY_COLOR: Record<EnergyType, string> = {
  hydrogen: 'var(--e-hydrogen)',
  lng: 'var(--e-lng)',
  diesel: 'var(--e-diesel)',
  electric: 'var(--e-electric)',
};
const ENERGY_LABEL: Record<EnergyType, string> = {
  hydrogen: '氢能',
  lng: '天然气',
  diesel: '柴油',
  electric: '纯电',
};

/** 是否为粗指针（触屏）；用于把悬浮明细从 hover 切换为点按触发 */
export const isCoarsePointer = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

export const energyColor = (t: EnergyType) => ENERGY_COLOR[t];
export const energyLabel = (t: EnergyType) => ENERGY_LABEL[t];

/* ── 卡片 ─────────────────────────── */
export function Card({
  title,
  icon,
  extra,
  children,
  style,
  noPad,
}: {
  title?: React.ReactNode;
  /** 标题图标：桌面端隐藏（保持原文字标题），移动端（≤639）仅显示图标（规范：尽量图标化） */
  icon?: React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
  noPad?: boolean;
}) {
  return (
    <div className="ls-card" style={style}>
      {title && (
        <div
          style={{
            padding: '14px 20px',
            borderBottom: '1px solid var(--td-component-stroke)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div className="ls-card-title">
            <span className="bar" />
            {icon && <span className="ls-card-icon">{icon}</span>}
            <span className="ls-card-title-text">{title}</span>
          </div>
          {extra}
        </div>
      )}
      <div className={noPad ? '' : 'ls-card-pad'}>{children}</div>
    </div>
  );
}

/* ── KPI 指标卡 ───────────────────── */
export function Kpi({
  label,
  value,
  unit,
  hint,
  accent,
  valueColor,
  icon,
  trend,
  tooltip,
  tooltipPlacement = 'left',
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
  accent?: string;
  valueColor?: string;
  icon?: React.ReactNode;
  trend?: { dir: 'up' | 'down' | 'flat'; text: string };
  /** 悬浮显示的构成明细 / 公式面板 */
  tooltip?: React.ReactNode;
  tooltipPlacement?: 'left' | 'right' | 'top' | 'bottom';
}) {
  const ac = accent || 'var(--td-brand-color)';
  const body = (
    <div className="ls-kpi" style={tooltip ? { cursor: 'help' } : undefined}>
      {accent && <div className="ls-kpi-accent" style={{ background: accent }} />}
      <div className="ls-kpi-top">
        <div className="ls-kpi-label">
          {tooltip ? (
            <span style={{ textDecoration: 'underline dotted', textUnderlineOffset: 3, textDecorationColor: 'var(--td-text-color-placeholder)' }}>
              {label}
            </span>
          ) : (
            label
          )}
        </div>
        {icon && (
          <span
            className="ls-kpi-ic"
            style={{ background: `color-mix(in srgb, ${ac} 14%, transparent)`, color: ac }}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="ls-kpi-value" style={{ color: valueColor }}>
        {value}
        {unit && <span className="ls-kpi-unit">{unit}</span>}
      </div>
      {trend && (
        <div className={`ls-kpi-trend ${trend.dir}`}>
          {trend.dir === 'up' ? '▲' : trend.dir === 'down' ? '▼' : '—'} {trend.text}
        </div>
      )}
      {hint && <div className="ls-kpi-hint">{hint}</div>}
    </div>
  );

  if (!tooltip) return body;
  // 触屏设备无 hover：改为点按触发，并避免贴边溢出
  const coarse = isCoarsePointer();
  return (
    <Popup
      content={tooltip}
      placement={coarse ? 'bottom' : tooltipPlacement}
      trigger={coarse ? 'click' : 'hover'}
      showArrow
      destroyOnClose
      overlayInnerStyle={{ padding: 0, borderRadius: 12, maxWidth: 'none' }}
    >
      {body}
    </Popup>
  );
}

/* ── 紧凑型 KPI 指标卡（IPPLUS 风格：左图标+大数字+标签） ───── */
export function MiniKpi({
  label,
  value,
  unit,
  accent,
  valueColor,
  icon,
  trend,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  unit?: string;
  accent?: string;
  valueColor?: string;
  icon?: React.ReactNode;
  trend?: { dir: 'up' | 'down' | 'flat'; text: string };
}) {
  const ac = accent || 'var(--td-brand-color)';
  return (
    <div className="ls-mini-kpi">
      {icon && (
        <span
          className="ls-mini-kpi-ic"
          style={{ background: `color-mix(in srgb, ${ac} 12%, transparent)`, color: ac }}
        >
          {icon}
        </span>
      )}
      <div className="ls-mini-kpi-body">
        <div className="ls-mini-kpi-label">
          <span>{label}</span>
          {trend && <span className={`ls-mini-kpi-trend ${trend.dir}`}>{trend.dir === 'up' ? '↑' : trend.dir === 'down' ? '↓' : '—'} {trend.text}</span>}
        </div>
        <div className="ls-mini-kpi-value" style={{ color: valueColor }}>
          {value}
          {unit && <span className="ls-mini-kpi-unit">{unit}</span>}
        </div>
      </div>
    </div>
  );
}

/* ── 状态标签 pill（IPPLUS 风格：胶囊+圆点） ───────── */
export function StatusPill({
  status,
  children,
}: {
  status: 'success' | 'warning' | 'error' | 'brand' | 'neutral';
  children: React.ReactNode;
}) {
  return <span className={`ls-status-pill ${status}`}>{children}</span>;
}

/* ── 进度条（细长圆头） ───────────────────────── */
export function Bar({ value, max = 100, color = 'var(--td-brand-color)' }: { value: number; max?: number; color?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="ls-bar">
      <i style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

/* ── 能源徽标 ─────────────────────── */
export function EnergyTag({ type }: { type: EnergyType }) {
  const c = ENERGY_COLOR[type];
  return (
    <span
      className="ls-etag"
      style={{ background: `color-mix(in srgb, ${c} 14%, transparent)`, color: c }}
    >
      <span className="ls-dot" style={{ background: c }} />
      {ENERGY_LABEL[type]}
    </span>
  );
}

/* ── 分组标题 ─────────────────────── */
export function GroupHead({ idx, name, extra }: { idx: React.ReactNode; name: string; extra?: React.ReactNode }) {
  return (
    <div className="ls-group-head" style={{ justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="ls-group-idx">{idx}</span>
        <span className="ls-group-name">{name}</span>
      </div>
      {extra}
    </div>
  );
}
