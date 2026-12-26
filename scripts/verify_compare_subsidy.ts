/**
 * 校验「多能源对比」中各能源列的折旧/租金是否使用「自身」的购置补贴与保险，
 * 而非错误沿用工作台（当前能源）的补贴/保险（v2.13.6 修复点）。
 *
 * 复刻 ComparePage.buildCompareScenario 的 cost 装配逻辑，逐列计算并断言：
 *   - 非当前能源列折旧 = (该能源购车价 − 该能源补贴) × 系数 ÷ (年限×12)
 *   - 与「错误沿用工作台补贴」的结果不相等（即确实修正了错配）
 */
import { calculate } from '../src/core/model';
import { VEHICLE_PRESETS, ENERGY_ORDER } from '../src/core/energy';
import { createDefaultScenario } from '../src/core/model';
import type { EnergyType, Scenario } from '../src/core/types';

// 复刻 ComparePage 中的装配逻辑（与源码保持一致）
function buildCompareScenario(
  base: Scenario,
  t: EnergyType,
  isCurrent: boolean,
  vehicleOv: Record<EnergyType, { purchasePrice: number; monthlyRent: number; subsidy: number; insuranceAnnual: number }>,
  cycleOv: Record<EnergyType, number>
): Scenario {
  return {
    ...base,
    roundTripDays: isCurrent ? base.roundTripDays : cycleOv[t],
    cost: {
      ...base.cost,
      subsidy: isCurrent ? base.cost.subsidy : vehicleOv[t].subsidy,
      insuranceAnnual: isCurrent ? base.cost.insuranceAnnual : vehicleOv[t].insuranceAnnual,
      purchasePrice: isCurrent ? base.cost.purchasePrice : vehicleOv[t].purchasePrice,
      monthlyRent: isCurrent ? base.cost.monthlyRent : vehicleOv[t].monthlyRent,
    },
    toll: base.toll,
  };
}

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error('  ✗ ' + msg);
    failures++;
  } else {
    console.log('  ✓ ' + msg);
  }
}

// 工作台的当前能源设为 LNG（补贴 0）。对比氢能/电动/柴油列，验证其使用各自的补贴。
const base = createDefaultScenario({ energy: { type: 'lng' } } as any);
console.log(`工作台当前能源：${base.energy.type}，补贴=${base.cost.subsidy}，保险=${base.cost.insuranceAnnual}`);

const vehicleOv = {} as Record<EnergyType, { purchasePrice: number; monthlyRent: number; subsidy: number; insuranceAnnual: number }>;
for (const t of ENERGY_ORDER)
  vehicleOv[t] = {
    purchasePrice: VEHICLE_PRESETS[t].purchasePrice,
    monthlyRent: VEHICLE_PRESETS[t].monthlyRent ?? base.cost.monthlyRent,
    subsidy: VEHICLE_PRESETS[t].subsidy,
    insuranceAnnual: VEHICLE_PRESETS[t].insuranceAnnual,
  };
const cycleOv = {} as Record<EnergyType, number>;
for (const t of ENERGY_ORDER) cycleOv[t] = Number(base.roundTripDays) || 1;

const c = base.cost;
const factor = 1 + c.annualRate * c.amortizeYears - c.residualRate;
const expectedDep = (purchase: number, subsidy: number) =>
  ((Math.max(0, purchase - subsidy) * factor) / (c.amortizeYears * 12)) * Math.max(0, base.vehicleCount);

for (const t of ENERGY_ORDER) {
  const isCurrent = t === base.energy.type;
  const sc = buildCompareScenario(base, t, isCurrent, vehicleOv, cycleOv);
  const r = calculate(sc);
  const vp = VEHICLE_PRESETS[t];

  console.log(`\n[${t}] 购车价=${vp.purchasePrice} 补贴=${vp.subsidy} 保险=${vp.insuranceAnnual}`);

  if (isCurrent) {
    // 当前列直接沿用工作台，折旧应等于 (base购车价 - base补贴)
    const exp = expectedDep(base.cost.purchasePrice, base.cost.subsidy);
    assert(Math.abs(r.fixedCost.depreciation - exp) < 1e-6, `当前列折旧使用工作台补贴 → ${r.fixedCost.depreciation.toFixed(2)} ≈ ${exp.toFixed(2)}`);
  } else {
    // 关键断言：非当前列折旧必须使用「该能源自身补贴」
    const expOwn = expectedDep(vp.purchasePrice, vp.subsidy);
    const expWrong = expectedDep(vp.purchasePrice, base.cost.subsidy); // 旧 bug：错用工作台补贴
    assert(
      Math.abs(r.fixedCost.depreciation - expOwn) < 1e-6,
      `非当前列折旧使用自身补贴 → ${r.fixedCost.depreciation.toFixed(2)} ≈ ${expOwn.toFixed(2)}`
    );
    if (vp.subsidy !== base.cost.subsidy) {
      assert(
        Math.abs(r.fixedCost.depreciation - expWrong) > 1e-3,
        `已修正错配：折旧 ≠ 错用工作台补贴(${expWrong.toFixed(2)})`
      );
      assert(expOwn !== expWrong, `补贴差异生效：${vp.subsidy} vs 工作台 ${base.cost.subsidy}`);
    } else {
      console.log(`  · 该能源补贴(${vp.subsidy}) == 工作台补贴，错配检查跳过`);
    }
  }

  // 保险应为该能源自身保险（非当前列）
  if (!isCurrent) {
    const expIns = (vp.insuranceAnnual / 12) * Math.max(0, base.vehicleCount);
    assert(Math.abs(r.fixedCost.insurance - expIns) < 1e-6, `非当前列保险使用自身保险 → ${r.fixedCost.insurance.toFixed(2)} ≈ ${expIns.toFixed(2)}`);
  } else {
    const expIns = (base.cost.insuranceAnnual / 12) * Math.max(0, base.vehicleCount);
    assert(Math.abs(r.fixedCost.insurance - expIns) < 1e-6, `当前列保险沿用工作台 → ${r.fixedCost.insurance.toFixed(2)} ≈ ${expIns.toFixed(2)}`);
  }
}

// 成本结构各分项之和 = 月总成本（一致性兜底）
console.log('\n[一致性] 成本结构分项之和 = 月总成本');
for (const t of ENERGY_ORDER) {
  const isCurrent = t === base.energy.type;
  const sc = buildCompareScenario(base, t, isCurrent, vehicleOv, cycleOv);
  const r = calculate(sc);
  const f = r.fixedCost;
  const sum =
    r.totalEnergyCost + r.totalToll + f.depreciation + f.trailerRent + f.driver + f.maintenance + f.tyre + f.insurance + f.misc + f.management;
  assert(Math.abs(sum - r.totalCost) < 1e-6, `[${t}] 分项之和 ${sum.toFixed(2)} = 总成本 ${r.totalCost.toFixed(2)}`);
}

console.log(failures === 0 ? '\n全部通过 ✅' : `\n失败 ${failures} 项 ❌`);
process.exit(failures === 0 ? 0 : 1);
