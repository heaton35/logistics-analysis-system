import type { EnergyMeta, EnergyType, EnergyParams, VehicleCostParams } from './types';

/** 能源类型元信息 */
export const ENERGY_META: Record<EnergyType, EnergyMeta> = {
  hydrogen: {
    type: 'hydrogen',
    label: '氢能',
    unit: '公斤',
    consumptionUnit: '公斤/百公里',
    color: '#0FBF8F',
    tollExemptEligible: true,
  },
  lng: {
    type: 'lng',
    label: '天然气(LNG)',
    unit: '公斤',
    consumptionUnit: '公斤/百公里',
    color: '#0B84FF',
    tollExemptEligible: false,
  },
  diesel: {
    type: 'diesel',
    label: '柴油',
    unit: '升',
    consumptionUnit: '升/百公里',
    color: '#8C6D3F',
    tollExemptEligible: false,
  },
  electric: {
    type: 'electric',
    label: '纯电动',
    unit: '度',
    consumptionUnit: '度/百公里',
    color: '#7B5CFA',
    tollExemptEligible: false,
  },
};

export const ENERGY_ORDER: EnergyType[] = ['hydrogen', 'lng', 'diesel', 'electric'];

/**
 * 各能源类型的行业默认参数
 * 数据来源：行业常规值与公开测算口径整理
 */
export const ENERGY_PRESETS: Record<EnergyType, EnergyParams> = {
  hydrogen: { type: 'hydrogen', consumptionPer100km: 12, unitPrice: 25 },
  lng: { type: 'lng', consumptionPer100km: 33, unitPrice: 5.7 },
  diesel: { type: 'diesel', consumptionPer100km: 35, unitPrice: 7.3 },
  electric: { type: 'electric', consumptionPer100km: 188, unitPrice: 0.75 },
};

/** 各能源类型的车辆购置价与补贴默认值（元） */
export const VEHICLE_PRESETS: Record<EnergyType, { purchasePrice: number; subsidy: number; insuranceAnnual: number; note: string }> = {
  hydrogen: {
    purchasePrice: 850000,
    subsidy: 200000,
    insuranceAnnual: 24000,
    note: '氢燃料电池牵引车，补贴总额约 20 万，补贴后企业自付约 65 万',
  },
  lng: {
    purchasePrice: 470000,
    subsidy: 0,
    insuranceAnnual: 22000,
    note: '陕汽 X5000S 560 AMT LNG 估算',
  },
  diesel: {
    purchasePrice: 450000,
    subsidy: 0,
    insuranceAnnual: 22000,
    note: '主流国六柴油牵引车',
  },
  electric: {
    purchasePrice: 550000,
    subsidy: 0,
    insuranceAnnual: 24000,
    note: '主流 400 度电池纯电动牵引车',
  },
};

/** 六轴货车高速通行费基准费率（元/公里） */
export const TOLL_RATE_SIX_AXLE = 3.099;

/** 车辆与人员成本默认参数 */
export function defaultVehicleCost(type: EnergyType): VehicleCostParams {
  const preset = VEHICLE_PRESETS[type];
  return {
    purchasePrice: preset.purchasePrice,
    subsidy: preset.subsidy,
    amortizeYears: 5,
    annualRate: 0.045,
    residualRate: 0.05,
    depreciationMode: 'depreciation',
    monthlyRent: 12000,
    trailerRent: 2000,
    maintenancePer100kKm: 20000,
    tyreCount: 28,
    tyreUnitPrice: 1000,
    tyreLifeKm: 150000,
    tyreFactor: 0.8,
    miscMonthly: 1000,
    driverPayMode: 'perTrip',
    // 单价口径为「每往返一趟」，与月拉运趟次同源（原表 900 元/单程 × 去返 2 程 = 1800 元/往返趟）
    driverPayUnit: 'roundTrip',
    driverPayPerTrip: 1800,
    driverMonthlySalary: 12000,
    insuranceAnnual: preset.insuranceAnnual,
    managementRate: 0.03,
  };
}
