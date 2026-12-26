/**
 * 校验「月度成本结构」悬浮说明中的公式与代入数据，与测算引擎 CalcResult 完全一致。
 * （CostTip 在 ResultPanel 中按相同口径展示，这里复算并比对 r 的真实输出。）
 * 运行：npx tsx scripts/verify_cost_tip.ts
 */
import { calculate, monthlyDepreciationPerVehicle, tyreCoefficient } from '../src/core/model';
import { createDefaultScenario } from '../src/core/model';
import { PRESET_SCENARIOS } from '../src/core/presets';
import type { Scenario } from '../src/core/types';

let pass = 0;
let fail = 0;
function ok(name: string, cond: boolean, detail = '') {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✅' : '❌'} ${(name + ' ').padEnd(50)} ${cond ? '' : '⚠️ ' + detail}`);
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= Math.max(1, Math.abs(b)) * eps;
const N = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return isFinite(n) ? n : 0;
};

const bases: Scenario[] = [
  createDefaultScenario({ mode: 'longHaul' }),
  createDefaultScenario({ mode: 'shuttle' }),
  ...PRESET_SCENARIOS.slice(0, 3).map((p) => p as Scenario),
];

for (const s of bases) {
  const r = calculate(s);
  const oneWay = N(s.oneWayDistanceKm);
  const vc = Math.max(0, N(s.vehicleCount));
  const trips = r.monthlyTrips;
  const isLong = s.mode === 'longHaul';
  const returnLoaded = isLong ? s.longHaulReturnLoaded !== false : false;
  const cons = N(s.energy.consumptionPer100km);
  const price = N(s.energy.unitPrice);
  // 月总里程口径统一：单边距离 × 2 × 趟次 × 车数（往返/单程载货均成立）
  const totalMonthlyKm = 2 * oneWay * trips * vc;
  const energyQty = (totalMonthlyKm * cons) / 100;
  const tollGross = s.toll.autoCalc ? oneWay * N(s.toll.ratePerKm) : N(s.toll.manualPerTrip);
  const tollNet = Math.max(0, tollGross - N(s.toll.exemptionPerTrip));
  const wearKm = r.wearKm;
  const tag = s.projectName ?? s.energy.type;

  ok(`[${tag}] 月总里程口径一致`, near(r.totalMonthlyKm, totalMonthlyKm));
  ok(`[${tag}] 月能源量口径一致`, near(r.totalEnergyQty, energyQty));
  ok(`[${tag}] 能源成本 = 月能源量×能源价`, near(r.totalEnergyCost, energyQty * price));
  ok(`[${tag}] 过路费 = 减免后单程×趟×车×2`, near(r.totalToll, tollNet * trips * vc * 2));

  const f = r.fixedCost;
  const c = s.cost;
  if (c.depreciationMode === 'rent') {
    ok(`[${tag}] 折旧(租赁)=租金×车`, near(f.depreciation, N(c.monthlyRent) * vc));
  } else {
    ok(`[${tag}] 折旧(自购)=单车月折旧×车`, near(f.depreciation, monthlyDepreciationPerVehicle(s) * vc));
  }
  ok(`[${tag}] 挂车租金=月租×车`, near(f.trailerRent, N(c.trailerRent) * vc));
  ok(`[${tag}] 保养=费率÷10万×里程`, near(f.maintenance, (N(c.maintenancePer100kKm) / 100000) * wearKm));
  ok(`[${tag}] 轮胎=轮胎系数×里程`, near(f.tyre, tyreCoefficient(s) * wearKm));
  ok(`[${tag}] 保险=年保费÷12×车`, near(f.insurance, (N(c.insuranceAnnual) / 12) * vc));
  ok(`[${tag}] 杂费=月杂费×车`, near(f.misc, N(c.miscMonthly) * vc));
  ok(`[${tag}] 管理=总收入×费率`, near(f.management, r.totalRevenue * N(c.managementRate)));
  ok(`[${tag}] 总成本=能源+过路+固定`, near(r.totalCost, r.totalEnergyCost + r.totalToll + f.total));
}

console.log(`\n${'═'.repeat(56)}`);
console.log(fail === 0 ? `✅ 全部通过（${pass} 项）` : `❌ ${fail} 项失败 / 共 ${pass + fail} 项`);
if (fail) process.exit(1);
