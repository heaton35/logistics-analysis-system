/**
 * 校验「多能源对比」当前能源类型的计算结果与工作台（calculate(scenario)）一致。
 * 回归点：switchEnergy 在 type === 当前类型时曾用预设默认值覆盖用户已编辑的能量/车辆参数，
 * 导致对比页当前能源数字与工作台对不上。
 * 运行：npx tsx scripts/verify_compare_consistency.ts
 */
import { createDefaultScenario, calculate, switchEnergy } from '../src/core/model';
import { PRESET_SCENARIOS } from '../src/core/presets';
import type { Scenario } from '../src/core/types';

let pass = 0;
let fail = 0;

const EPS = 1e-6;
function numEq(name: string, a: number, b: number, eps = EPS) {
  const ok = Math.abs(a - b) <= eps;
  ok ? pass++ : fail++;
  console.log(
    `${ok ? '✅' : '❌'} ${name.padEnd(40)} 对比=${a.toFixed(4)}　工作台=${b.toFixed(4)}${ok ? '' : '　⚠️ 不一致'}`
  );
}

// 用户在工作台里编辑过的场景：自定义能耗、能源价、车价、保险、过路费减免
function editedScenario(base: Scenario): Scenario {
  const s: Scenario = JSON.parse(JSON.stringify(base));
  s.energy.consumptionPer100km = 12.5; // 自定义百公里能耗
  s.energy.unitPrice = 33.3; // 自定义能源价
  s.cost.purchasePrice = 1_280_000; // 自定义车价
  s.cost.insuranceAnnual = 48_000; // 自定义保险
  s.toll.exemptionPerTrip = 90; // 自定义过路费减免
  return s;
}

const METRICS: Array<[string, (r: ReturnType<typeof calculate>) => number]> = [
  ['totalRevenue', (r) => r.totalRevenue],
  ['totalCost', (r) => r.totalCost],
  ['totalEnergyCost', (r) => r.totalEnergyCost],
  ['totalToll', (r) => r.totalToll],
  ['grossProfit', (r) => r.grossProfit],
  ['netProfit', (r) => r.netProfit],
  ['netProfitPerVehicle', (r) => r.netProfitPerVehicle],
  ['grossMargin', (r) => r.grossMargin],
  ['netMargin', (r) => r.netMargin],
  ['costPerKm', (r) => r.costPerKm],
  ['breakEven.breakEvenUnitPrice', (r) => r.breakEven.breakEvenUnitPrice],
  ['breakEven.priceSafetyMargin', (r) => r.breakEven.priceSafetyMargin],
  ['fixedCost.driver', (r) => r.fixedCost.driver],
  ['fixedCost.depreciation', (r) => r.fixedCost.depreciation],
  ['fixedCost.insurance', (r) => r.fixedCost.insurance],
];

console.log('\n══ 1. 当前能源类型：对比结果必须 == 工作台结果（含用户编辑）══');
const tests: Array<[string, Scenario]> = [
  ['长途·往返载货', editedScenario(createDefaultScenario({ mode: 'longHaul' }))],
  ['长途·单程载货', editedScenario({ ...createDefaultScenario({ mode: 'longHaul' }), longHaulReturnLoaded: false })],
  ['短驳', editedScenario(createDefaultScenario({ mode: 'shuttle' }))],
  ...PRESET_SCENARIOS.slice(0, 3).map((p) => [p.projectName, editedScenario(p as Scenario)] as [string, Scenario]),
];

for (const [name, sc] of tests) {
  const wb = calculate(sc); // 工作台口径
  const cmp = calculate(switchEnergy(sc, sc.energy.type)); // 对比页当前能源口径
  console.log(`\n── ${name}（当前能源=${sc.energy.type}）──`);
  for (const [m, pick] of METRICS) numEq(`  ${m}`, pick(cmp), pick(wb));
}

console.log('\n══ 2. 其他能源类型：对比结果仍须使用各自预设（不应 == 工作台）══');
{
  const sc = editedScenario(createDefaultScenario({ mode: 'longHaul' }));
  const wb = calculate(sc);
  const others = (['hydrogen', 'lng', 'diesel', 'electric'] as const).filter((t) => t !== sc.energy.type);
  for (const t of others) {
    const r = calculate(switchEnergy(sc, t));
    const diff = Math.abs(r.totalEnergyCost - wb.totalEnergyCost) > 1e-3 || Math.abs(r.totalCost - wb.totalCost) > 1e-3;
    const ok = diff; // 期望：切换到不同能源后数字确实变了（说明预设生效）
    ok ? pass++ : fail++;
    console.log(`${ok ? '✅' : '❌'} 切到 ${t.padEnd(9)} 数字发生变化（预设生效）　对比总成本=${r.totalCost.toFixed(0)}`);
  }
}

console.log(`\n${'═'.repeat(56)}`);
console.log(fail === 0 ? `✅ 全部通过（${pass} 项）` : `❌ ${fail} 项失败 / 共 ${pass + fail} 项`);
if (fail) process.exit(1);
