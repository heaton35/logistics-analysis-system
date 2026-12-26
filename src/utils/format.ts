/** 数值格式化工具 */

export const yuan = (v: number, digits = 0): string => {
  if (!isFinite(v)) return '—';
  return '¥' + v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

export const num = (v: number, digits = 0): string => {
  if (!isFinite(v)) return '—';
  return v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

export const pct = (v: number, digits = 1): string => {
  if (!isFinite(v)) return '—';
  return v.toFixed(digits) + '%';
};

/** 万元 */
export const wan = (v: number, digits = 1): string => {
  if (!isFinite(v)) return '—';
  return (v / 10000).toFixed(digits) + '万';
};

/** 盈利红、亏损绿（中国财务惯例）；非有限值（NaN/Infinity）返回中性（不误染） */
export const profitColor = (v: number): string | undefined =>
  !isFinite(v) ? undefined : v >= 0 ? 'var(--profit-up)' : 'var(--profit-down)';
