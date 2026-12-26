/**
 * 驾驶员工资口径校验
 *
 * 背景：修复前 driverLegs = isLongHaul ? 2 : loadedLegCount，导致
 *   ① 「趟」一词两义 —— 全系统「趟」= 往返一趟，唯独司机工资按单程计价；
 *   ② 长途单向载货（去载返空）计 2 程，短驳（同样去载返空）计 1 程，同样作业付酬差 2 倍。
 *
 * 修复后：driverPayLegs 由 cost.driverPayUnit 显式决定
 *   - 'roundTrip'（默认，含历史数据）→ 1
 *   - 'loadedLeg'                     → loadedLegCount
 */
import { calculate, createDefaultScenario } from '../src/core/model';
import type { Scenario } from '../src/core/types';

let pass = 0;
let fail = 0;

function check(name: string, actual: number, expected: number, tol = 1e-6) {
  const ok = Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));
  if (ok) {
    pass++;
    console.log(`  ✅ ${name}: ${actual.toLocaleString('zh-CN')}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}: 实际 ${actual.toLocaleString('zh-CN')} ≠ 预期 ${expected.toLocaleString('zh-CN')}`);
  }
}

function mk(p: Partial<Scenario>, cost: Partial<Scenario['cost']> = {}): Scenario {
  const base = createDefaultScenario(p);
  return { ...base, cost: { ...base.cost, ...cost } };
}

console.log('═'.repeat(74));
console.log('【场景 1】华电项目复现：按趟计费，一趟 400 元，一月 30 趟，1 辆车');
console.log('═'.repeat(74));
{
  // 月拉运趟次 = 月作业天数 ÷ 往返 1 趟周期 = 30 ÷ 1 = 30 趟
  const s = mk(
    { mode: 'longHaul', longHaulReturnLoaded: true, vehicleCount: 1, workDaysPerMonth: 30, roundTripDays: 1 },
    { driverPayMode: 'perTrip', driverPayUnit: 'roundTrip', driverPayPerTrip: 400 },
  );
  const r = calculate(s);
  check('月拉运趟次', r.monthlyTrips, 30);
  check('驾驶员计价程数倍率 driverPayLegs', r.driverPayLegs, 1);
  check('驾驶员工资 = 400 × 30 趟 × 1 辆', r.fixedCost.driver, 12000);
  console.log('  ── 对照：修复前口径（400 元当作单程价 × 2 程）会算出 24000 元 ──');
}

console.log('\n' + '═'.repeat(74));
console.log('【场景 2】历史数据兼容：未写 driverPayUnit 的旧方案自动按「每往返趟」');
console.log('═'.repeat(74));
{
  const s = mk(
    { mode: 'longHaul', longHaulReturnLoaded: true, vehicleCount: 3, workDaysPerMonth: 30, roundTripDays: 1 },
    { driverPayMode: 'perTrip', driverPayPerTrip: 400 },
  );
  delete (s.cost as Partial<Scenario['cost']>).driverPayUnit; // 模拟 localStorage 里的旧数据
  const r = calculate(s);
  check('driverPayLegs（缺省应为 1）', r.driverPayLegs, 1);
  check('驾驶员工资 = 400 × 30 趟 × 3 辆', r.fixedCost.driver, 36000);
}

console.log('\n' + '═'.repeat(74));
console.log('【场景 3】「每载货单程」口径：长途往返载货 = 2 程');
console.log('═'.repeat(74));
{
  const s = mk(
    { mode: 'longHaul', longHaulReturnLoaded: true, vehicleCount: 1, workDaysPerMonth: 30, roundTripDays: 1 },
    { driverPayMode: 'perTrip', driverPayUnit: 'loadedLeg', driverPayPerTrip: 400 },
  );
  const r = calculate(s);
  check('载货程数 loadedLegCount', r.loadedLegCount, 2);
  check('driverPayLegs', r.driverPayLegs, 2);
  check('驾驶员工资 = 400 × 30 趟 × 2 程', r.fixedCost.driver, 24000);
}

console.log('\n' + '═'.repeat(74));
console.log('【场景 4】跨模式一致性：长途单向载货 vs 短驳（同为「去载返空」）');
console.log('═'.repeat(74));
{
  const common = { vehicleCount: 2, workDaysPerMonth: 26, roundTripDays: 0.5 } as Partial<Scenario>;
  const costRT = { driverPayMode: 'perTrip' as const, driverPayUnit: 'roundTrip' as const, driverPayPerTrip: 350 };
  const costLeg = { driverPayMode: 'perTrip' as const, driverPayUnit: 'loadedLeg' as const, driverPayPerTrip: 350 };

  const longOneWay = calculate(mk({ ...common, mode: 'longHaul', longHaulReturnLoaded: false }, costRT));
  const shuttle = calculate(mk({ ...common, mode: 'shuttle' }, costRT));
  check('长途单向 driverPayLegs', longOneWay.driverPayLegs, 1);
  check('短驳     driverPayLegs', shuttle.driverPayLegs, 1);
  check('两者工资相同（52 趟 × 350 × 2 辆）', longOneWay.fixedCost.driver, 36400);
  check('短驳工资', shuttle.fixedCost.driver, 36400);
  console.log('  ── 修复前：长途单向 72800 元、短驳 36400 元，同样作业差 2 倍 ──');

  const longOneWayLeg = calculate(mk({ ...common, mode: 'longHaul', longHaulReturnLoaded: false }, costLeg));
  const shuttleLeg = calculate(mk({ ...common, mode: 'shuttle' }, costLeg));
  check('「每载货单程」口径下长途单向仍为 1 程', longOneWayLeg.driverPayLegs, 1);
  check('「每载货单程」口径下短驳仍为 1 程', shuttleLeg.driverPayLegs, 1);
}

console.log('\n' + '═'.repeat(74));
console.log('【场景 5】固定月薪制不受影响，且不随趟次变化');
console.log('═'.repeat(74));
{
  const s = mk(
    { mode: 'shuttle', vehicleCount: 5, workDaysPerMonth: 26, roundTripDays: 0.5 },
    { driverPayMode: 'monthly', driverMonthlySalary: 11000 },
  );
  const r = calculate(s);
  check('驾驶员工资 = 11000 × 5 辆', r.fixedCost.driver, 55000);
  const s2 = { ...s, workDaysPerMonth: 15 };
  check('作业天数减半后工资不变', calculate(s2).fixedCost.driver, 55000);
}

console.log('\n' + '═'.repeat(74));
console.log('【场景 6】内置预设数值不变（长途 900 元/单程 → 1800 元/往返趟）');
console.log('═'.repeat(74));
{
  const s = mk(
    { mode: 'longHaul', longHaulReturnLoaded: true, vehicleCount: 1, workDaysPerMonth: 30, roundTripDays: 4 },
  );
  const r = calculate(s);
  check('月拉运趟次 = 30 ÷ 4', r.monthlyTrips, 7.5);
  check('默认趟单价（元/往返趟）', s.cost.driverPayPerTrip, 1800);
  check('驾驶员工资 = 1800 × 7.5 趟（与修复前 900×7.5×2 一致）', r.fixedCost.driver, 13500);
}

console.log('\n' + '═'.repeat(74));
console.log(`结果：${pass} 项通过 / ${fail} 项失败`);
console.log('═'.repeat(74));
if (fail > 0) process.exit(1);
