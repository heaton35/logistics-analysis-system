/**
 * 全局测算方案上下文
 * ─────────────────────────────────────────
 * 单一数据源：所有页面共享同一个 scenario；
 * 任何参数变更立即在本地引擎重算（零延迟联动），
 * 无需等待网络往返。
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Scenario, CalcResult, EnergyType } from '../core/types';
import { calculate, switchEnergy, createDefaultScenario } from '../core/model';
import { PRESET_SCENARIOS } from '../core/presets';
import { api, type MetaData, type RouteResult } from '../api/logistics';

const STORAGE_KEY = 'logistics.currentScenario';
const SAVED_KEY = 'logistics.savedScenarios';
const ACTIVE_KEY = 'logistics.activeBusinessId';

function loadSaved(): Scenario[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.filter((s: Scenario) => s && s.energy && s.outbound && s.cost);
    }
  } catch {
    /* ignore */
  }
  return [];
}

interface ScenarioCtx {
  scenario: Scenario;
  result: CalcResult;
  meta: MetaData | null;
  presets: Scenario[];
  /** 深路径更新，如 update('outbound.unitPrice', 270) */
  update: (path: string, value: unknown) => void;
  /** 批量合并 */
  patch: (partial: Partial<Scenario>) => void;
  replace: (s: Scenario) => void;
  reset: () => void;
  changeEnergy: (t: EnergyType) => void;
  /** 路线规划结果回填 */
  applyRoute: (r: RouteResult) => void;
  /** 最近一次路线规划结果 */
  lastRoute: RouteResult | null;
  setLastRoute: (r: RouteResult | null) => void;
  /** 对比池：多能源对比选中的能源类型 */
  compareTypes: EnergyType[];
  setCompareTypes: (t: EnergyType[]) => void;
  /** 已保存业务库（本地持久化） */
  savedBusinesses: Scenario[];
  /** 当前正在编辑的业务 id（来自业务库；未关联时为 null） */
  activeBusinessId: string | null;
  /** 命名保存当前测算为一项业务；优先按当前关联业务 id 覆盖，其次同名覆盖 */
  saveBusiness: (name?: string) => void;
  /** 载入某业务到工作台继续编辑 */
  loadBusiness: (id: string) => void;
  /** 新建一项业务：写入业务库 + 载入为当前测算方案，返回业务 id */
  createBusiness: (draft: Scenario) => string;
  /** 局部更新某业务（编辑业务信息）；若为当前关联业务则同步到工作台 */
  updateBusiness: (id: string, patch: Partial<Scenario>) => void;
  /** 复制一项业务 */
  duplicateBusiness: (id: string) => void;
  /** 删除业务 */
  deleteBusiness: (id: string) => void;
  /** 重命名业务 */
  renameBusiness: (id: string, name: string) => void;
  /** 导出全部业务为 JSON 文件 */
  exportBusiness: () => void;
  /** 从 JSON 文件导入业务（追加/覆盖同名） */
  importBusiness: (file: File) => Promise<void>;
}

const Ctx = createContext<ScenarioCtx | null>(null);

/** 按 'a.b.c' 路径不可变写入 */
function setByPath<T extends object>(obj: T, path: string, value: unknown): T {
  const keys = path.split('.');
  const clone: any = Array.isArray(obj) ? [...(obj as any)] : { ...obj };
  let cur = clone;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    cur[k] = Array.isArray(cur[k]) ? [...cur[k]] : { ...cur[k] };
    cur = cur[k];
  }
  cur[keys[keys.length - 1]] = value;
  return clone as T;
}

/** 规范化场景：补齐新版本字段，消除旧数据歧义（如 longHaulReturnLoaded 缺省） */
function normalizeScenario(s: Scenario): Scenario {
  const next: Scenario = { ...s };
  if (next.mode === 'longHaul' && typeof next.longHaulReturnLoaded !== 'boolean') {
    next.longHaulReturnLoaded = true; // 长途默认往返都载货
  }
  return next;
}

function loadInitial(): Scenario {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Scenario;
      if (s && s.energy && s.outbound && s.cost) return normalizeScenario(s);
    }
  } catch {
    /* ignore */
  }
  // 首次打开（无本地存档）用空白草稿，不能落内置示例方案，
  // 否则未新建任何业务时，顶栏/工作台会显示一条看似真实存在的业务。
  // 示例数据仍可通过「业务模板一键导入」使用。
  return normalizeScenario(createDefaultScenario());
}

export function ScenarioProvider({ children }: { children: React.ReactNode }) {
  const [scenario, setScenario] = useState<Scenario>(loadInitial);
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [lastRoute, setLastRoute] = useState<RouteResult | null>(null);
  const [savedBusinesses, setSavedBusinesses] = useState<Scenario[]>(loadSaved);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_KEY);
    } catch {
      return null;
    }
  });
  const [compareTypes, setCompareTypes] = useState<EnergyType[]>([
    'hydrogen',
    'lng',
    'diesel',
    'electric',
  ]);

  // 元数据只拉一次
  useEffect(() => {
    api.meta().then(setMeta).catch(() => void 0);
  }, []);

  // 本地持久化（防抖）
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(scenario));
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [scenario]);

  // 已保存业务库持久化
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(savedBusinesses));
    } catch {
      /* ignore */
    }
  }, [savedBusinesses]);

  // 当前关联业务持久化
  useEffect(() => {
    try {
      if (activeBusinessId) localStorage.setItem(ACTIVE_KEY, activeBusinessId);
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {
      /* ignore */
    }
  }, [activeBusinessId]);

  // 本地同步计算 —— 参数一动，结果立刻联动
  const result = useMemo(() => calculate(scenario), [scenario]);

  const update = useCallback((path: string, value: unknown) => {
    setScenario((prev) => setByPath(prev, path, value));
  }, []);

  const patch = useCallback((partial: Partial<Scenario>) => {
    setScenario((prev) => ({ ...prev, ...partial }));
  }, []);

  // 载入示例 / 外部方案：脱离业务库关联，避免误覆盖已保存业务
  const replace = useCallback((s: Scenario) => {
    setScenario(normalizeScenario(s));
    setActiveBusinessId(null);
  }, []);

  const reset = useCallback(() => {
    setScenario(createDefaultScenario());
    setActiveBusinessId(null);
  }, []);

  const changeEnergy = useCallback((t: EnergyType) => {
    setScenario((prev) => switchEnergy(prev, t));
  }, []);

  const applyRoute = useCallback((r: RouteResult) => {
    setLastRoute(r);
    setScenario((prev) => {
      const next: Scenario = {
        ...prev,
        origin: r.origin.name,
        destination: r.destination.name,
        oneWayDistanceKm: r.distanceKm,
        outbound: {
          ...prev.outbound,
          routeName: `${shortName(r.origin.name)}-${shortName(r.destination.name)}`,
        },
        inbound: {
          ...prev.inbound,
          routeName: `${shortName(r.destination.name)}-${shortName(r.origin.name)}`,
        },
      };
      // 高德返回了实际收费金额时，同步为手工过路费基准
      if (r.tolls > 0) {
        next.toll = { ...prev.toll, autoCalc: false, manualPerTrip: r.tolls };
      }
      return next;
    });
  }, []);

  const saveBusiness = useCallback((name?: string) => {
    const now = new Date().toISOString();
    const finalName = (name && name.trim()) || scenario.projectName || '未命名业务';
    let targetId = activeBusinessId;
    setSavedBusinesses((prev) => {
      // 优先按「当前关联业务 id」覆盖，保证编辑同一条业务不会产生副本
      let idx = targetId ? prev.findIndex((x) => x.id === targetId) : -1;
      if (idx < 0) idx = prev.findIndex((x) => x.projectName === finalName);
      const snapshot: Scenario = { ...scenario, projectName: finalName, updatedAt: now };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...snapshot, id: prev[idx].id, createdAt: prev[idx].createdAt || now };
        targetId = prev[idx].id;
        return copy;
      }
      const newId = `biz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      targetId = newId;
      return [...prev, { ...snapshot, id: newId, createdAt: now }];
    });
    if (targetId) setActiveBusinessId(targetId);
    setScenario((prev) => (prev.projectName === finalName ? prev : { ...prev, projectName: finalName }));
  }, [scenario, activeBusinessId]);

  const loadBusiness = useCallback((id: string) => {
    const b = savedBusinesses.find((x) => x.id === id);
    if (b) {
      setScenario(normalizeScenario({ ...b }));
      setActiveBusinessId(id);
    }
  }, [savedBusinesses]);

  /** 新建业务：写库 + 载入工作台 */
  const createBusiness = useCallback((draft: Scenario) => {
    const now = new Date().toISOString();
    const id = `biz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const biz = normalizeScenario({ ...draft, id, createdAt: now, updatedAt: now });
    setSavedBusinesses((prev) => [...prev, biz]);
    setScenario(biz);
    setActiveBusinessId(id);
    return id;
  }, []);

  const updateBusiness = useCallback((id: string, patch: Partial<Scenario>) => {
    const now = new Date().toISOString();
    setSavedBusinesses((prev) =>
      prev.map((x) => (x.id === id ? normalizeScenario({ ...x, ...patch, id, updatedAt: now }) : x))
    );
    if (activeBusinessId === id) {
      setScenario((s) => normalizeScenario({ ...s, ...patch, updatedAt: now }));
    }
  }, [activeBusinessId]);

  const duplicateBusiness = useCallback((id: string) => {
    const now = new Date().toISOString();
    setSavedBusinesses((prev) => {
      const src = prev.find((x) => x.id === id);
      if (!src) return prev;
      const copy: Scenario = {
        ...src,
        id: `biz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        projectName: `${src.projectName} 副本`,
        createdAt: now,
        updatedAt: now,
      };
      return [...prev, copy];
    });
  }, []);

  const deleteBusiness = useCallback((id: string) => {
    setSavedBusinesses((prev) => prev.filter((x) => x.id !== id));
    setActiveBusinessId((cur) => (cur === id ? null : cur));
  }, []);

  const renameBusiness = useCallback((id: string, name: string) => {
    setSavedBusinesses((prev) =>
      prev.map((x) => (x.id === id ? { ...x, projectName: name, updatedAt: new Date().toISOString() } : x))
    );
    if (activeBusinessId === id) {
      setScenario((s) => ({ ...s, projectName: name }));
    }
  }, [activeBusinessId]);

  const exportBusiness = useCallback(() => {
    const blob = new Blob([JSON.stringify(savedBusinesses, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `物流业务库_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [savedBusinesses]);

  const importBusiness = useCallback(async (file: File) => {
    const text = await file.text();
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) throw new Error('文件格式不正确');
    const cleaned = arr.filter((s: Scenario) => s && s.energy && s.outbound && s.cost) as Scenario[];
    setSavedBusinesses((prev) => {
      const map = new Map(prev.map((x) => [x.projectName, x]));
      for (const c of cleaned) map.set(c.projectName, c); // 同名覆盖
      return Array.from(map.values());
    });
  }, []);

  const value: ScenarioCtx = {
    scenario,
    result,
    meta,
    presets: PRESET_SCENARIOS,
    update,
    patch,
    replace,
    reset,
    changeEnergy,
    applyRoute,
    lastRoute,
    setLastRoute,
    compareTypes,
    setCompareTypes,
    savedBusinesses,
    activeBusinessId,
    saveBusiness,
    loadBusiness,
    createBusiness,
    updateBusiness,
    duplicateBusiness,
    deleteBusiness,
    renameBusiness,
    exportBusiness,
    importBusiness,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function shortName(v: string) {
  return v.replace(/^中国/, '').slice(0, 12);
}

export function useScenario() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useScenario 必须在 ScenarioProvider 内使用');
  return v;
}
