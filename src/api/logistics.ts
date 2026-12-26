/**
 * 物流测算 - 前端 API 封装（纯前端自包含模式）
 * ─────────────────────────────────────────
 * 全部在浏览器本地完成：
 *  · 核心测算 → core/model 本地引擎
 *  · 元数据 / 预置场景 → core/energy、core/presets
 *  · 配置 / 方案存档 → localStorage
 *  · 路线规划 → 高德 JS API（amapClient）
 *  · Excel 导出 → ExcelJS（excelClient）
 * 不再依赖任何后端服务，部署为静态站点即可「打开即用、零安装」。
 */
import type { Scenario, CalcResult, EnergyType } from '../core/types';
import type { SensitivityPoint, SensitivityKey } from '../core/model';
import { calculate, switchEnergy, sensitivity, createDefaultScenario } from '../core/model';
import {
  ENERGY_META,
  ENERGY_PRESETS,
  VEHICLE_PRESETS,
  TOLL_RATE_SIX_AXLE,
} from '../core/energy';
import { PRESET_SCENARIOS, CARGO_TYPES } from '../core/presets';
import { planRoute, tips, getMapKeys, type PlanRouteResult } from './amapClient';
import { exportScenariosXlsx } from './excelClient';

export type RouteResult = PlanRouteResult;

export interface EnergyMetaItem {
  label: string;
  unit: string;
  priceLabel: string;
  consumptionLabel: string;
  color: string;
  tollExemptEligible: boolean;
  subsidyEligible: boolean;
}

export interface MetaData {
  energyMeta: Record<EnergyType, EnergyMetaItem>;
  energyPresets: Record<EnergyType, { consumptionPer100km: number; unitPrice: number }>;
  vehiclePresets: Record<EnergyType, Record<string, number>>;
  cargoTypes: string[];
  tollRateSixAxle: number;
}

const CONFIG_KEY = 'logistics.config';
const SAVE_KEY = 'logistics.savedScenarios';

function readConfig(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
  } catch {
    return {};
  }
}
function writeConfig(patch: Record<string, unknown>): Record<string, unknown> {
  const next = { ...readConfig(), ...patch };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  return next;
}
function mask(v: unknown): string {
  const s = String(v || '');
  if (!s) return '';
  return s.length <= 8 ? '****' : s.slice(0, 4) + '****' + s.slice(-2);
}

function buildMeta(): MetaData {
  const energyMeta = {} as Record<EnergyType, EnergyMetaItem>;
  (Object.keys(ENERGY_META) as EnergyType[]).forEach((t) => {
    const m = ENERGY_META[t];
    energyMeta[t] = {
      label: m.label,
      unit: m.unit,
      priceLabel: `元/${m.unit}`,
      consumptionLabel: m.consumptionUnit,
      color: m.color,
      tollExemptEligible: m.tollExemptEligible,
      subsidyEligible: t === 'hydrogen',
    };
  });
  const energyPresets = {} as Record<EnergyType, { consumptionPer100km: number; unitPrice: number }>;
  (Object.keys(ENERGY_PRESETS) as EnergyType[]).forEach((t) => {
    energyPresets[t] = {
      consumptionPer100km: ENERGY_PRESETS[t].consumptionPer100km,
      unitPrice: ENERGY_PRESETS[t].unitPrice,
    };
  });
  const vehiclePresets = {} as Record<EnergyType, Record<string, number>>;
  (Object.keys(VEHICLE_PRESETS) as EnergyType[]).forEach((t) => {
    const v = VEHICLE_PRESETS[t];
    vehiclePresets[t] = { purchasePrice: v.purchasePrice, subsidy: v.subsidy, insuranceAnnual: v.insuranceAnnual };
  });
  return { energyMeta, energyPresets, vehiclePresets, cargoTypes: CARGO_TYPES, tollRateSixAxle: TOLL_RATE_SIX_AXLE };
}

function listScenariosLocal(): Array<{ id: string; projectName: string; data: Scenario; createdAt: string; updatedAt: string }> {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) || '[]');
  } catch {
    return [];
  }
}

export const api = {
  meta: () => Promise.resolve<MetaData>(buildMeta()),

  presets: () => Promise.resolve<Scenario[]>([...PRESET_SCENARIOS]),

  defaultScenario: () => Promise.resolve<Scenario>(PRESET_SCENARIOS[0] ?? createDefaultScenario()),

  calc: (scenario: Scenario) => Promise.resolve<CalcResult>(calculate(scenario)),

  compare: (scenario: Scenario, energyTypes: EnergyType[]) =>
    Promise.resolve(
      energyTypes.map((t) => {
        const sc = switchEnergy(scenario, t);
        return { energyType: t, scenario: sc, result: calculate(sc) };
      })
    ),

  sensitivity: (scenario: Scenario, key: SensitivityKey, steps = 21, range = 0.4) =>
    Promise.resolve<SensitivityPoint[]>(sensitivity(scenario, key, steps, range)),

  /* 方案存档（localStorage） */
  listScenarios: () =>
    Promise.resolve<Array<{ id: string; projectName: string; data: Scenario; createdAt: string; updatedAt: string }>>(
      listScenariosLocal()
    ),

  saveScenario: (s: Scenario) => {
    const arr = listScenariosLocal();
    const now = new Date().toISOString();
    const id = s.id || `sc_${Date.now()}`;
    const idx = arr.findIndex((x) => x.id === id);
    const rec = {
      id,
      projectName: s.projectName,
      data: { ...s, id },
      createdAt: idx >= 0 ? arr[idx].createdAt : now,
      updatedAt: now,
    };
    if (idx >= 0) arr[idx] = rec;
    else arr.push(rec);
    localStorage.setItem(SAVE_KEY, JSON.stringify(arr));
    return Promise.resolve<{ id: string }>({ id });
  },

  deleteScenario: async (id: string) => {
    const arr = listScenariosLocal().filter((x) => x.id !== id);
    localStorage.setItem(SAVE_KEY, JSON.stringify(arr));
    return Promise.resolve(true);
  },

  /* 配置 */
  getConfig: () => {
    const c = readConfig();
    const k = getMapKeys();
    return Promise.resolve({
      tollRatePerKm: (c.tollRatePerKm as number) ?? TOLL_RATE_SIX_AXLE,
      amapWebKeyConfigured: !!k.webKey,
      amapWebKeyMasked: mask(k.webKey),
      amapJsKeyConfigured: !!k.jsKey,
      amapJsKeyMasked: mask(k.jsKey),
      amapJsSecretConfigured: !!k.jsSecret,
    });
  },
  saveConfig: (patch: Record<string, unknown>) => {
    writeConfig(patch);
    return Promise.resolve(undefined);
  },
  mapKey: () => {
    const k = getMapKeys();
    return Promise.resolve({ jsKey: k.jsKey, jsSecret: k.jsSecret });
  },

  /* 高德（JS API 直连） */
  tips: (keywords: string) => tips(keywords),
  route: (params: { origin: string; destination: string; weight?: number; axis?: number; load?: number; policy?: number }) =>
    planRoute(params),

  /* 导出（前端 ExcelJS，带公式） */
  exportXlsx: (scenarios: Scenario[], fileName?: string) => exportScenariosXlsx(scenarios, fileName),
};
