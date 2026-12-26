/**
 * 校验：过路费新增「高速路比例」参数
 *  - 默认值 50（%）；缺失时向后兼容按 50 处理
 *  - 费率自动测算：单程过路费 = 单边里程 × 费率 × 高速路比例 / 100
 *  - 手工填写模式：忽略高速路比例
 */
import { calculate, createDefaultScenario } from '../src/core/model';
import { ENERGY_ORDER } from '../src/core/energy';
import type { Scenario, EnergyType } from '../src/core/types';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = '') => {
  if (cond) { pass++; }
  else { fail++; console.log(`  ❌ ${name} ${extra}`); }
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

console.log('══ 1. 默认值与向后兼容 ══');
for (const t of ENERGY_ORDER) {
  const sc = createDefaultScenario({ mode: 'longHaul', type: t as EnergyType }) as Scenario;
  ok(`[${t}] createDefaultScenario.highwayRatio=50`, sc.toll.highwayRatio === 50);
}
// 旧场景缺字段 → 视为 50
{
  const old = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  const { highwayRatio, ...rest } = old.toll;
  const legacy = { ...old, toll: rest } as Scenario; // 故意去掉 highwayRatio
  ok('缺 highwayRatio 场景仍可计算（rc 兜底 50）', !Number.isNaN(calculate(legacy).totalToll));
}

console.log('══ 2. 费率自动测算：公式正确 ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  base.toll = { ...base.toll, autoCalc: true, ratePerKm: 3.099, highwayRatio: 50 };
  const oneWay = base.oneWayDistanceKm;
  const rate = base.toll.ratePerKm;
  const ratio = base.toll.highwayRatio;
  const r = calculate(base);
  const expectGrossPerTrip = oneWay * rate * (ratio / 100);
  // 月过路费 = 减免后单程 × 趟次 × 车数 × 2（往返）
  const net = Math.max(0, expectGrossPerTrip - base.toll.exemptionPerTrip);
  const trips = base.workDaysPerMonth / base.roundTripDays;
  const expectTotal = net * trips * base.vehicleCount * 2;
  ok('单程过路费=单边×费率×比例', near(r.totalToll / (trips * base.vehicleCount * 2), net, 1e-3), `net=${net}`);
  ok('月总过路费一致', near(r.totalToll, expectTotal, 1e-3), `got=${r.totalToll} exp=${expectTotal}`);
}

console.log('══ 3. 高速路比例变化传导（免减去零，验证线性） ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  base.toll = { ...base.toll, autoCalc: true, ratePerKm: 3.099, highwayRatio: 50, exemptionPerTrip: 0 };
  const r50 = calculate(base).totalToll;
  base.toll = { ...base.toll, highwayRatio: 100 };
  const r100 = calculate(base).totalToll;
  ok('比例 50→100 → 过路费翻倍（减免为0时线性）', near(r100, r50 * 2, 1e-3), `50=${r50} 100=${r100}`);
  base.toll = { ...base.toll, highwayRatio: 0 };
  const r0 = calculate(base).totalToll;
  ok('比例=0 → 过路费为 0', near(r0, 0, 1e-3), `got=${r0}`);
}

console.log('══ 4. 手工填写模式忽略高速路比例 ══');
{
  const base = createDefaultScenario({ mode: 'longHaul' }) as Scenario;
  base.toll = { ...base.toll, autoCalc: false, manualPerTrip: 800, highwayRatio: 100 };
  const r = calculate(base);
  const trips = base.workDaysPerMonth / base.roundTripDays;
  const expectTotal = Math.max(0, 800 - base.toll.exemptionPerTrip) * trips * base.vehicleCount * 2;
  ok('手工模式不受高速路比例影响', near(r.totalToll, expectTotal, 1e-3), `got=${r.totalToll} exp=${expectTotal}`);
}

console.log('══ 5. 短驳模式同样成立 ══');
{
  const base = createDefaultScenario({ mode: 'shuttle' }) as Scenario;
  base.toll = { ...base.toll, autoCalc: true, ratePerKm: 3.099, highwayRatio: 50 };
  const oneWay = base.oneWayDistanceKm, rate = base.toll.ratePerKm, ratio = base.toll.highwayRatio;
  const r = calculate(base);
  const net = Math.max(0, oneWay * rate * (ratio / 100) - base.toll.exemptionPerTrip);
  const trips = base.workDaysPerMonth / base.roundTripDays;
  const expectTotal = net * trips * base.vehicleCount * 2;
  ok('短驳月过路费一致', near(r.totalToll, expectTotal, 1e-3), `got=${r.totalToll} exp=${expectTotal}`);
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail > 0) process.exit(1);
console.log('🎉 高速路比例口径校验全部通过');
