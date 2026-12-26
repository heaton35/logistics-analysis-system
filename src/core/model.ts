/**
 * 物流运营分析系统 - 测算核心引擎
 *
 * 公式采用通用物流测算口径，并做了三处工程化增强：
 *  1. 原表按单车测算（车辆数固定为 1），本引擎支持车队口径与单车口径双输出；
 *  2. 里程统一按往返口径：车辆必须返回起点，返程里程客观存在，
 *     故任何模式下 月总里程 = 单边距离 × 2 × 月拉运趟次 × 车辆数；
 *  3. 过路费支持按六轴货车费率（3.099 元/公里）自动测算，也支持手工填写实测值。
 */

import type {
  Scenario,
  LegResult,
  FixedCostBreakdown,
  CalcResult,
  BreakEven,
  EnergyType,
} from './types';
import { ENERGY_PRESETS, VEHICLE_PRESETS, ENERGY_META, TOLL_RATE_SIX_AXLE, defaultVehicleCost } from './energy';

const safeDiv = (a: number, b: number): number => (b === 0 || !isFinite(b) ? 0 : a / b);
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return isFinite(n) ? n : 0;
};

/** 轮胎损耗系数（元/公里）= 轮胎条数 × 单价 × 折损系数 ÷ 极限里程 */
export function tyreCoefficient(s: Scenario): number {
  const { tyreCount, tyreUnitPrice, tyreFactor, tyreLifeKm } = s.cost;
  return safeDiv(num(tyreCount) * num(tyreUnitPrice) * num(tyreFactor), num(tyreLifeKm));
}

/** 月车辆折旧（单车，元/月）= 购置净价 ×（1 + 年化利率×年限 − 残值率）÷（年限 × 12） */
export function monthlyDepreciationPerVehicle(s: Scenario): number {
  const c = s.cost;
  if (c.depreciationMode === 'rent') return num(c.monthlyRent);
  const net = Math.max(0, num(c.purchasePrice) - num(c.subsidy));
  const factor = 1 + num(c.annualRate) * num(c.amortizeYears) - num(c.residualRate);
  return safeDiv(net * factor, num(c.amortizeYears) * 12);
}

/** 核心测算 */
export function calculate(scenario: Scenario): CalcResult {
  const s = scenario;
  const vehicleCount = Math.max(0, num(s.vehicleCount));
  const trips = safeDiv(num(s.workDaysPerMonth), num(s.roundTripDays));
  const oneWay = num(s.oneWayDistanceKm);
  const isLongHaul = s.mode === 'longHaul';
  // 长途默认往返都载货（兼容旧数据：缺省视为 true）；可切换为单向载货（仅去程，按单程口径测算）
  const returnLoaded = isLongHaul ? s.longHaulReturnLoaded !== false : false;
  const loadedLegCount = returnLoaded ? 2 : 1;

  // 行程里程倍数：车辆必须回到起点，返程里程客观存在，任何模式下均计入。
  //  - 往返载货（长途去返皆有货）：拆成两个载货程，每程各跑 1×单边，合计 2×单边 → runMultiplier=1；
  //  - 单程载货（长途仅去程载货 / 短驳）：只有一个载货程，但车要跑完整往返（去载+回空）→ runMultiplier=2。
  // 因此无论何种模式，恒有：月总里程 = 单边距离 × 2 × 月拉运趟次 × 车辆数
  // （「月拉运趟次 = 月作业天数 ÷ 往返1趟周期」，趟次本身即往返口径）。
  const runMultiplier = returnLoaded ? 1 : 2;

  const legDefs = loadedLegCount === 2 ? [s.outbound, s.inbound] : [s.outbound];

  const energyConsumption = num(s.energy.consumptionPer100km);
  const energyPrice = num(s.energy.unitPrice);

  const tollGrossPerTrip = s.toll.autoCalc
    ? oneWay * num(s.toll.ratePerKm) * (num(s.toll.highwayRatio ?? 50) / 100)
    : num(s.toll.manualPerTrip);
  const tollNetPerTrip = Math.max(0, tollGrossPerTrip - num(s.toll.exemptionPerTrip));

  // 运单价分母（吨公里价）：
  //  - 单边载货（长途单向 / 短驳）：仅去程有货、返程空驶，车辆仍要走完整往返，
  //    运单价按往返全程（2 × 单边运距）摊薄；
  //  - 往返载货（长途去返皆有货）：各程按各自单边运距计价。
  const priceDistance = (isLongHaul ? !returnLoaded : true) ? oneWay * 2 : oneWay;
  const legs: LegResult[] = legDefs.map((leg) => {
    const monthlyKm = oneWay * trips * vehicleCount * runMultiplier;
    const monthlyTons = num(leg.loadTons) * trips * vehicleCount;
    const monthlyRevenue = num(leg.unitPrice) * monthlyTons;
    // 单趟能源成本：与「趟 = 往返一趟」口径一致（单边载货程按 2×单边计，往返载货则每程各 1×单边）
    const energyCostPerTrip = safeDiv(oneWay * runMultiplier * energyConsumption * energyPrice, 100);
    const monthlyEnergyQty = safeDiv(monthlyKm * energyConsumption, 100);
    const monthlyEnergyCost = monthlyEnergyQty * energyPrice;
    const monthlyToll = tollNetPerTrip * trips * vehicleCount * runMultiplier;

    return {
      key: leg.key,
      routeName: leg.routeName,
      cargoName: leg.cargoName,
      pricePerTonKm: safeDiv(num(leg.unitPrice), priceDistance),
      monthlyTons,
      monthlyKm,
      monthlyRevenue,
      energyCostPerTrip,
      monthlyEnergyQty,
      monthlyEnergyCost,
      tollGrossPerTrip,
      tollNetPerTrip,
      monthlyToll,
    };
  });

  const totalMonthlyTons = legs.reduce((a, l) => a + l.monthlyTons, 0);
  const totalMonthlyKm = legs.reduce((a, l) => a + l.monthlyKm, 0);
  const totalRevenue = legs.reduce((a, l) => a + l.monthlyRevenue, 0);
  const totalEnergyQty = legs.reduce((a, l) => a + l.monthlyEnergyQty, 0);
  const totalEnergyCost = legs.reduce((a, l) => a + l.monthlyEnergyCost, 0);
  const totalToll = legs.reduce((a, l) => a + l.monthlyToll, 0);

  // 平均运单价（吨公里价）：
  //  - 往返载货 =（去程吨公里价 + 返程吨公里价）÷ 2
  //  - 单边载货 = 唯一载货程的吨公里价（已按 2 × 单边运距摊薄）
  const avgPricePerTonKm = legs.length
    ? legs.reduce((a, l) => a + l.pricePerTonKm, 0) / legs.length
    : 0;
  // 总吨公里（仅用于成本侧「单吨公里成本」，按实际承运吨 × 单边里程计）
  const totalTonKm = legs.reduce((a, l) => a + l.monthlyTons * oneWay, 0);

  // ===== 固定成本（车队口径） =====
  const wearKm = totalMonthlyKm;
  const depreciation = monthlyDepreciationPerVehicle(s) * vehicleCount;
  const trailerRent = num(s.cost.trailerRent) * vehicleCount;
  const maintenance = safeDiv(num(s.cost.maintenancePer100kKm), 100000) * wearKm;
  const tyre = tyreCoefficient(s) * wearKm;
  const misc = num(s.cost.miscMonthly) * vehicleCount;
  // 驾驶员趟计月结的计价程数倍率：
  //  - 'roundTrip'（默认）：单价即「每往返一趟」的价，倍率 1。与全系统「趟」的口径一致
  //    （月拉运趟次 = 月作业天数 ÷ 往返 1 趟周期，月总里程 = 单边 × 2 × 趟次）。
  //  - 'loadedLeg'：单价是「每载货单程」的价，按实际载货程数计（长途往返 2；长途单向 / 短驳 1）。
  const driverPayLegs = s.cost.driverPayUnit === 'loadedLeg' ? loadedLegCount : 1;
  const driver =
    s.cost.driverPayMode === 'perTrip'
      ? num(s.cost.driverPayPerTrip) * trips * driverPayLegs * vehicleCount
      : num(s.cost.driverMonthlySalary) * vehicleCount;
  const insurance = safeDiv(num(s.cost.insuranceAnnual), 12) * vehicleCount;
  const management = totalRevenue * num(s.cost.managementRate);

  const fixedCost: FixedCostBreakdown = {
    depreciation,
    trailerRent,
    maintenance,
    tyre,
    misc,
    driver,
    insurance,
    management,
    total: depreciation + trailerRent + maintenance + tyre + misc + driver + insurance + management,
  };

  const totalCost = totalEnergyCost + totalToll + fixedCost.total;
  const grossProfit = totalRevenue - totalCost;
  const taxRate = num(s.taxRate);
  const netProfit = grossProfit > 0 ? grossProfit * (1 - taxRate) : grossProfit;

  // ===== 盈亏平衡 =====
  const costExceptManagement = totalCost - management;
  const mgmtRate = num(s.cost.managementRate);
  const priceFactor = safeDiv(costExceptManagement, totalRevenue * (1 - mgmtRate));
  const breakEvenUnitPrice = priceFactor * num(s.outbound.unitPrice);
  const breakEvenEnergyPrice = safeDiv(totalRevenue - totalToll - fixedCost.total, totalEnergyQty);

  // 随趟次线性变化的贡献额
  const variablePerTrip = safeDiv(
    totalRevenue - totalEnergyCost - totalToll - maintenance - tyre - management -
      (s.cost.driverPayMode === 'perTrip' ? driver : 0),
    trips
  );
  const fixedIrrespectiveOfTrips =
    depreciation + trailerRent + misc + insurance + (s.cost.driverPayMode === 'monthly' ? driver : 0);
  const breakEvenTrips = variablePerTrip > 0 ? safeDiv(fixedIrrespectiveOfTrips, variablePerTrip) : Infinity;

  const breakEven: BreakEven = {
    priceFactor,
    breakEvenUnitPrice,
    breakEvenEnergyPrice,
    breakEvenTrips,
    currentTrips: trips,
    priceSafetyMargin: (1 - priceFactor) * 100,
    energySafetyMargin: energyPrice > 0 ? (breakEvenEnergyPrice / energyPrice - 1) * 100 : 0,
  };

  return {
    scenario: s,
    monthlyTrips: trips,
    loadedLegCount,
    driverPayLegs,
    legs,
    avgPricePerTonKm,
    totalMonthlyTons,
    totalMonthlyKm,
    wearKm,
    totalRevenue,
    totalEnergyQty,
    totalEnergyCost,
    totalToll,
    fixedCost,
    totalCost,
    grossProfit,
    netProfit,
    netProfitPerVehicle: safeDiv(netProfit, vehicleCount),
    grossMargin: safeDiv(grossProfit, totalRevenue),
    netMargin: safeDiv(netProfit, totalRevenue),
    costPerKm: safeDiv(totalCost, totalMonthlyKm),
    costPerTonKm: safeDiv(totalCost, totalTonKm),
    breakEven,
  };
}

/** 深拷贝方案 */
export function cloneScenario(s: Scenario): Scenario {
  return JSON.parse(JSON.stringify(s)) as Scenario;
}

/** 把方案切换到另一种能源类型（同步替换能耗、价格、车价、补贴、过路费减免） */
export function switchEnergy(s: Scenario, type: EnergyType): Scenario {
  // 切换到与当前相同的能源类型：直接保留用户已编辑的全部参数（能量/车辆/过路费等），
  // 不再用预设默认值覆盖。否则「多能源对比」中当前能源的计算结果会与工作台（calculate(scenario)）不一致。
  if (type === s.energy.type) return cloneScenario(s);
  const next = cloneScenario(s);
  next.energy = { ...ENERGY_PRESETS[type] };
  const vp = VEHICLE_PRESETS[type];
  next.cost = {
    ...next.cost,
    purchasePrice: vp.purchasePrice,
    subsidy: vp.subsidy,
    insuranceAnnual: vp.insuranceAnnual,
  };
  if (!ENERGY_META[type].tollExemptEligible) {
    next.toll = { ...next.toll, exemptionPerTrip: 0 };
  }
  return next;
}

/** 敏感性扫描：围绕某一变量在 ±range 区间内取样，返回净利润曲线 */
export type SensitivityKey =
  | 'unitPrice'
  | 'energyPrice'
  | 'oneWayDistance'
  | 'trips'
  | 'loadTons'
  | 'tollExemption';

export interface SensitivityPoint {
  x: number;
  netProfit: number;
  grossProfit: number;
  ratio: number;
}

export function sensitivity(
  scenario: Scenario,
  key: SensitivityKey,
  steps = 21,
  range = 0.4
): SensitivityPoint[] {
  const base = getSensitivityBase(scenario, key);
  const points: SensitivityPoint[] = [];
  for (let i = 0; i < steps; i++) {
    const ratio = 1 - range + (2 * range * i) / (steps - 1);
    const value = base * ratio;
    const s = applySensitivity(scenario, key, value);
    const r = calculate(s);
    points.push({ x: value, netProfit: r.netProfit, grossProfit: r.grossProfit, ratio });
  }
  return points;
}

function getSensitivityBase(s: Scenario, key: SensitivityKey): number {
  switch (key) {
    case 'unitPrice':
      return num(s.outbound.unitPrice);
    case 'energyPrice':
      return num(s.energy.unitPrice);
    case 'oneWayDistance':
      return num(s.oneWayDistanceKm);
    case 'trips':
      return safeDiv(num(s.workDaysPerMonth), num(s.roundTripDays));
    case 'loadTons':
      return num(s.outbound.loadTons);
    case 'tollExemption':
      return Math.max(num(s.toll.exemptionPerTrip), 1);
  }
}

function applySensitivity(scenario: Scenario, key: SensitivityKey, value: number): Scenario {
  const s = cloneScenario(scenario);
  switch (key) {
    case 'unitPrice': {
      const factor = safeDiv(value, num(scenario.outbound.unitPrice));
      s.outbound.unitPrice = value;
      s.inbound.unitPrice = num(scenario.inbound.unitPrice) * (isFinite(factor) ? factor : 1);
      break;
    }
    case 'energyPrice':
      s.energy.unitPrice = value;
      break;
    case 'oneWayDistance':
      s.oneWayDistanceKm = value;
      break;
    case 'trips':
      s.roundTripDays = safeDiv(num(scenario.workDaysPerMonth), value);
      break;
    case 'loadTons':
      s.outbound.loadTons = value;
      s.inbound.loadTons = value;
      break;
    case 'tollExemption':
      s.toll.exemptionPerTrip = value;
      break;
  }
  return s;
}

/** 生成一个默认方案 */
export function createDefaultScenario(partial?: Partial<Scenario>): Scenario {
  const type: EnergyType = partial?.energy?.type ?? 'hydrogen';
  const base: Scenario = {
    id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectName: '新建测算项目',
    mode: 'longHaul',
    longHaulReturnLoaded: true,
    vehicleCount: 1,
    workDaysPerMonth: 30,
    roundTripDays: 4,
    oneWayDistanceKm: 1166,
    origin: '',
    destination: '',
    outbound: { key: 'outbound', routeName: '去程', cargoName: '焦炭', unitPrice: 270, loadTons: 32 },
    inbound: { key: 'inbound', routeName: '返程', cargoName: '铁矿石', unitPrice: 168, loadTons: 32 },
    countEmptyReturn: false,
    energy: { ...ENERGY_PRESETS[type] },
    toll: {
      ratePerKm: TOLL_RATE_SIX_AXLE,
      autoCalc: false,
      manualPerTrip: 1800,
      exemptionPerTrip: type === 'hydrogen' ? 1100 : 0,
      highwayRatio: 50,
    },
    cost: defaultVehicleCost(type),
    taxRate: 0.2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  return { ...base, ...partial } as Scenario;
}
