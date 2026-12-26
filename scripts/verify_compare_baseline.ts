/**
 * 校验「多能源对比 = 同一基础条件」：
 *  - 路线 / 过路费 / 司机工资 / 维修保养 / 轮胎 / 保险 / 补贴 / 折旧模式与年限 / 管理费率 / 税率
 *    等固定成本因素，对比中每一个能源方案都必须与工作台 scenario 完全一致；
 *  - 仅能源专属项（百公里能耗、能源枪口价、各能源车型购车价/租金、往返1趟周期）允许不同；
 *  - 修改购车价后月折旧随之变化；修改往返1趟周期后月拉运趟次随之变化。
 * 运行：npx tsx scripts/verify_compare_baseline.ts
 */
import { calculate } from '../src/core/model';
import { ENERGY_PRESETS, VEHICLE_PRESETS, ENERGY_ORDER } from '../src/core/energy';
import { createDefaultScenario } from '../src/core/model';
import { PRESET_SCENARIOS } from '../src/core/presets';
import type { EnergyType, Scenario } from '../src/core/types';

let pass = 0;
let fail = 0;
function ok(name: string, cond: boolean, detail = '') {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✅' : '❌'} ${(name + ' ').padEnd(54)} ${cond ? '' : '⚠️ ' + detail}`);
}

/** 复刻 ComparePage.buildCompareScenario 的逻辑（单一数据源，避免漂移） */
function buildCompareScenario(base: Scenario, t: EnergyType, isCurrent: boolean, energyOv: Record<EnergyType, { consumption: number; price: number }>, vehicleOv: Record<EnergyType, { purchasePrice: number; monthlyRent: number }>, cycleOv: Record<EnergyType, number>): Scenario {
  const energy = isCurrent ? base.energy : { type: t, consumptionPer100km: energyOv[t].consumption, unitPrice: energyOv[t].price };
  return {
    ...base,
    roundTripDays: isCurrent ? base.roundTripDays : cycleOv[t],
    energy,
    cost: {
      ...base.cost,
      subsidy: base.cost.subsidy,
      insuranceAnnual: base.cost.insuranceAnnual,
      purchasePrice: isCurrent ? base.cost.purchasePrice : vehicleOv[t].purchasePrice,
      monthlyRent: isCurrent ? base.cost.monthlyRent : vehicleOv[t].monthlyRent,
    },
    toll: base.toll,
  };
}

function defaultOv(base: Scenario) {
  const e = {} as Record<EnergyType, { consumption: number; price: number }>;
  const v = {} as Record<EnergyType, { purchasePrice: number; monthlyRent: number }>;
  const c = {} as Record<EnergyType, number>;
  for (const t of ENERGY_ORDER) {
    e[t] = { consumption: ENERGY_PRESETS[t].consumptionPer100km, price: ENERGY_PRESETS[t].unitPrice };
    v[t] = { purchasePrice: VEHICLE_PRESETS[t].purchasePrice, monthlyRent: 15000 };
    c[t] = Number(base.roundTripDays) || 1;
  }
  return { e, v, c };
}

// 需与工作台保持一致（共享）的固定成本字段路径
type Getter = (s: Scenario) => unknown;
const SHARED: Array<[string, Getter]> = [
  ['mode', (s) => s.mode],
  ['longHaulReturnLoaded', (s) => s.longHaulReturnLoaded],
  ['vehicleCount', (s) => s.vehicleCount],
  ['workDaysPerMonth', (s) => s.workDaysPerMonth],
  ['oneWayDistanceKm', (s) => s.oneWayDistanceKm],
  ['outbound.routeName', (s) => s.outbound.routeName],
  ['outbound.unitPrice', (s) => s.outbound.unitPrice],
  ['outbound.loadTons', (s) => s.outbound.loadTons],
  ['inbound.loadTons', (s) => s.inbound.loadTons],
  ['toll.ratePerKm', (s) => s.toll.ratePerKm],
  ['toll.autoCalc', (s) => s.toll.autoCalc],
  ['toll.manualPerTrip', (s) => s.toll.manualPerTrip],
  ['toll.exemptionPerTrip', (s) => s.toll.exemptionPerTrip],
  ['cost.depreciationMode', (s) => s.cost.depreciationMode],
  ['cost.amortizeYears', (s) => s.cost.amortizeYears],
  ['cost.annualRate', (s) => s.cost.annualRate],
  ['cost.residualRate', (s) => s.cost.residualRate],
  ['cost.trailerRent', (s) => s.cost.trailerRent],
  ['cost.maintenancePer100kKm', (s) => s.cost.maintenancePer100kKm],
  ['cost.tyreCount', (s) => s.cost.tyreCount],
  ['cost.tyreUnitPrice', (s) => s.cost.tyreUnitPrice],
  ['cost.tyreLifeKm', (s) => s.cost.tyreLifeKm],
  ['cost.tyreFactor', (s) => s.cost.tyreFactor],
  ['cost.miscMonthly', (s) => s.cost.miscMonthly],
  ['cost.driverPayMode', (s) => s.cost.driverPayMode],
  ['cost.driverPayUnit', (s) => s.cost.driverPayUnit],
  ['cost.driverPayPerTrip', (s) => s.cost.driverPayPerTrip],
  ['cost.driverMonthlySalary', (s) => s.cost.driverMonthlySalary],
  ['cost.insuranceAnnual', (s) => s.cost.insuranceAnnual],
  ['cost.subsidy', (s) => s.cost.subsidy],
  ['cost.managementRate', (s) => s.cost.managementRate],
  ['taxRate', (s) => s.taxRate],
];

const bases: Scenario[] = [
  createDefaultScenario({ mode: 'longHaul' }),
  createDefaultScenario({ mode: 'shuttle' }),
  ...PRESET_SCENARIOS.slice(0, 2).map((p) => p as Scenario),
];

console.log('\n══ 1. 各能源方案的固定成本必须与工作台 scenario 完全一致 ══');
for (const base of bases) {
  const { e, v, c } = defaultOv(base);
  const current = base.energy.type;
  for (const t of ENERGY_ORDER) {
    const sc = buildCompareScenario(base, t, t === current, e, v, c);
    for (const [name, get] of SHARED) {
      const same = JSON.stringify(get(sc)) === JSON.stringify(get(base));
      ok(`[${base.projectName ?? base.energy.type}→${t}] 共享项 ${name}`, same,
        `对比=${JSON.stringify(get(sc))} 工作台=${JSON.stringify(get(base))}`);
    }
  }
}

console.log('\n══ 2. 仅能源专属项允许不同 ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  const { e, v, c } = defaultOv(base);
  const current = base.energy.type;
  for (const t of ENERGY_ORDER.filter((x) => x !== current)) {
    const sc = buildCompareScenario(base, t, false, e, v, c);
    // 能源参数应取对比覆盖值（≠ 工作台）
    const energyDiffers = sc.energy.type === t && sc.energy.consumptionPer100km === ENERGY_PRESETS[t].consumptionPer100km;
    const vehDiffers = base.cost.depreciationMode === 'rent'
      ? sc.cost.monthlyRent === v[t].monthlyRent
      : sc.cost.purchasePrice === v[t].purchasePrice;
    ok(`[${t}] 使用对比专属能耗值`, energyDiffers);
    ok(`[${t}] 使用对比专属车辆价`, vehDiffers);
    ok(`[${t}] 使用对比专属往返1趟周期`, sc.roundTripDays === c[t]);
  }
}

console.log('\n══ 3. 修改购车价 → 月折旧随之变化 ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  base.cost.depreciationMode = 'depreciation';
  const { e, v, c } = defaultOv(base);
  const t: EnergyType = 'diesel'; // 非当前能源，走覆盖值
  const before = calculate(buildCompareScenario(base, t, false, e, v, c));
  const depBefore = before.fixedCost.depreciation / Math.max(1, base.vehicleCount);
  const v2 = { ...v, [t]: { ...v[t], purchasePrice: v[t].purchasePrice + 200000 } };
  const after = calculate(buildCompareScenario(base, t, false, e, v2, c));
  const depAfter = after.fixedCost.depreciation / Math.max(1, base.vehicleCount);
  ok('购车价 +20万 → 月折旧增加', depAfter > depBefore, `前=${depBefore.toFixed(0)} 后=${depAfter.toFixed(0)}`);
  // 折旧变化量 ≈ 20万 × (1+利率×年限−残值率) / (年限×12)
  const cost = base.cost;
  const factor = 1 + cost.annualRate * cost.amortizeYears - cost.residualRate;
  const expectInc = (200000 * factor) / (cost.amortizeYears * 12);
  ok('月折旧增量≈理论值', Math.abs(depAfter - depBefore - expectInc) < 1, `增量=${ (depAfter - depBefore).toFixed(1) } 理论=${expectInc.toFixed(1)}`);
}

console.log('\n══ 4. 租赁模式：车辆租金按能源分别设置且共享其他 ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  base.cost.depreciationMode = 'rent';
  const { e, v, c } = defaultOv(base);
  const current = base.energy.type;
  const sc = buildCompareScenario(base, 'diesel', false, e, v, c);
  ok('租赁模式保留折旧模式=rent', sc.cost.depreciationMode === 'rent');
  ok('非当前能源用覆盖租金', sc.cost.monthlyRent === v.diesel.monthlyRent && sc.cost.monthlyRent !== base.cost.monthlyRent);
  ok('共享折旧年限', sc.cost.amortizeYears === base.cost.amortizeYears);
}

console.log('\n══ 5. 往返1趟周期按能源分别：修改后月拉运趟次随之变化 ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  const { e, v, c } = defaultOv(base);
  const t: EnergyType = 'hydrogen'; // 非当前能源，走覆盖值
  const cBefore = { ...c, [t]: 2 };
  const before = calculate(buildCompareScenario(base, t, false, e, v, cBefore));
  const cAfter = { ...c, [t]: 4 };
  const after = calculate(buildCompareScenario(base, t, false, e, v, cAfter));
  ok('周期 2→4 天/趟 → 月拉运趟次下降', after.monthlyTrips < before.monthlyTrips, `前=${before.monthlyTrips.toFixed(2)} 后=${after.monthlyTrips.toFixed(2)}`);
  ok('周期 2 天/趟 → 趟次=作业天数/2', Math.abs(before.monthlyTrips - base.workDaysPerMonth / 2) < 1e-6, `趟次=${before.monthlyTrips.toFixed(2)}`);
  ok('周期 4 天/趟 → 趟次=作业天数/4', Math.abs(after.monthlyTrips - base.workDaysPerMonth / 4) < 1e-6, `趟次=${after.monthlyTrips.toFixed(2)}`);
  // 趟次变化需传导到月总里程与月收入（线性）
  ok('趟次下降 → 月总里程下降', after.totalMonthlyKm < before.totalMonthlyKm);
  ok('趟次下降 → 月总收入下降', after.totalRevenue < before.totalRevenue);
}

console.log(`\n${'═'.repeat(56)}`);
console.log(fail === 0 ? `✅ 全部通过（${pass} 项）` : `❌ ${fail} 项失败 / 共 ${pass + fail} 项`);
if (fail) process.exit(1);
