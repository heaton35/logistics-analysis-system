/**
 * 业务库筛选状态 —— 全局单一数据源
 * ─────────────────────────────────────────
 * 顶栏筛选条（App.tsx）与业务库页内工具栏（HomePage.tsx）共享同一份状态，
 * 改任意一处，另一处与列表结果同步更新。
 *
 * 说明：sortBy 不计入 activeCount（排序不算“筛选条件”，不应点亮徽标）。
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

export interface BizFilter {
  /** 关键词：匹配项目名 / 货物 / 线路 */
  keyword: string;
  /** 能源类型：all | hydrogen | lng | diesel | electric */
  energy: string;
  /** 业务模式：all | longHaul | shuttle */
  mode: string;
  /** 盈亏状态：all | profit | loss */
  profit: string;
  /** 车辆数下限（null = 不限） */
  vehicleMin: number | null;
  /** 车辆数上限（null = 不限） */
  vehicleMax: number | null;
  /** 排序：time_desc | time_asc | profit_desc | profit_asc */
  sortBy: string;
}

export const DEFAULT_FILTER: BizFilter = {
  keyword: '',
  energy: 'all',
  mode: 'all',
  profit: 'all',
  vehicleMin: null,
  vehicleMax: null,
  sortBy: 'time_desc',
};

interface FilterCtx {
  filter: BizFilter;
  /** 局部更新（合并） */
  setFilter: (patch: Partial<BizFilter>) => void;
  /** 重置为默认值（保留排序） */
  reset: () => void;
  /** 生效中的筛选条件数量（不含排序），用于徽标提示 */
  activeCount: number;
}

const Ctx = createContext<FilterCtx | null>(null);

export function FilterProvider({ children }: { children: React.ReactNode }) {
  const [filter, setState] = useState<BizFilter>(DEFAULT_FILTER);

  const setFilter = useCallback((patch: Partial<BizFilter>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  // 重置筛选但保留用户当前排序偏好
  const reset = useCallback(() => {
    setState((prev) => ({ ...DEFAULT_FILTER, sortBy: prev.sortBy }));
  }, []);

  const activeCount = useMemo(() => {
    let n = 0;
    if (filter.keyword.trim()) n++;
    if (filter.energy !== 'all') n++;
    if (filter.mode !== 'all') n++;
    if (filter.profit !== 'all') n++;
    if (filter.vehicleMin !== null) n++;
    if (filter.vehicleMax !== null) n++;
    return n;
  }, [filter]);

  const value = useMemo(
    () => ({ filter, setFilter, reset, activeCount }),
    [filter, setFilter, reset, activeCount]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBizFilter() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBizFilter 必须在 FilterProvider 内使用');
  return v;
}

/** 高级筛选面板中的选项常量（与顶栏、页内工具栏共用） */
export const PROFIT_OPTIONS = [
  { label: '全部状态', value: 'all' },
  { label: '仅盈利', value: 'profit' },
  { label: '仅亏损', value: 'loss' },
];

export const MODE_OPTIONS = [
  { label: '全部业务模式', value: 'all' },
  { label: '长途', value: 'longHaul' },
  { label: '短驳', value: 'shuttle' },
];

export const ENERGY_FILTER_OPTIONS = [
  { label: '全部能源类型', value: 'all' },
  { label: '氢能', value: 'hydrogen' },
  { label: '天然气', value: 'lng' },
  { label: '柴油', value: 'diesel' },
  { label: '纯电', value: 'electric' },
];

export const SORT_FILTER_OPTIONS = [
  { label: '添加时间（新 → 旧）', value: 'time_desc' },
  { label: '添加时间（旧 → 新）', value: 'time_asc' },
  { label: '盈利能力（高 → 低）', value: 'profit_desc' },
  { label: '盈利能力（低 → 高）', value: 'profit_asc' },
];
