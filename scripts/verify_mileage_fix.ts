/**
 * 校验「月总里程 / 能源总成本」口径修正
 *
 * 期望恒等式（用户口径）：
 *   月总里程   = 单边距离 × 2 × 月拉运趟次 × 车辆数
 *   月能源消耗 = 月总里程 ÷ 100 × 百公里能耗
 *   能源总成本 = 月总里程 ÷ 100 × 百公里能耗 × 能源单价
 *   月总过路费 = 单程净过路费 × 2 × 月拉运趟次 × 车辆数
 *   单趟能源成本 × 月趟次 × 车辆数 = 月能源总成本（自洽性）
 *
 * 并复刻 Excel 导出公式，验证与引擎结果同源。
 */
import { calculate, createDefaultScenario } from '../src/core/model';
import type { Scenario } from '../src/core/types';

const EPS = 1e-6;
const approx = (a: number, b: number) => Math.abs(a - b) < EPS || Math.abs(a - b) / Math.max(1, Math.abs(b)) < 1e-9;

function check(label: string, s: Scenario) {
  const r = calculate(s);
  const isLong = s.mode === 'longHaul';
  const returnLoaded = isLong && s.longHaulReturnLoaded !== false;
  const oneWay = s.oneWayDistanceKm;
  const trips = s.roundTripDays === 0 ? 0 : s.workDaysPerMonth / s.roundTripDays;
  const vc = s.vehicleCount;
  const cons = s.energy.consumptionPer100km;
  const price = s.energy.unitPrice;

  // ===== 期望值（用户口径）=====
  const expectKm = oneWay * 2 * trips * vc;
  const expectQty = (expectKm / 100) * cons;
  const expectEnergyCost = expectQty * price;

  const grossToll = s.toll.autoCalc ? oneWay * s.toll.ratePerKm * ((s.toll.highwayRatio ?? 50) / 100) : s.toll.manualPerTrip;
  const netToll = Math.max(0, grossToll - s.toll.exemptionPerTrip);
  const expectToll = netToll * 2 * trips * vc;

  // ===== Excel 导出公式复刻 =====
  //  长途：C 列 runMul=1 + D 列（dTravel=true）各 1×单边
  //  短驳：C 列 runMul=2，D 列为 0
  const runMul = isLong ? 1 : 2;
  const dTravel = isLong;
  const xlsxKmC = oneWay * trips * vc * runMul;
  const xlsxKmD = dTravel ? oneWay * trips * vc : 0;
  const xlsxKm = xlsxKmC + xlsxKmD;
  const xlsxQty = (xlsxKmC * cons) / 100 + (dTravel ? (xlsxKmD * cons) / 100 : 0);
  const xlsxEnergyCost = xlsxQty * price;

  // 单趟能源成本自洽性：Σ(各程单趟成本) × 趟次 × 车数 == 月能源总成本
  const perTripSum = r.legs.reduce((a, l) => a + l.energyCostPerTrip, 0);
  const perTripRollup = perTripSum * trips * vc;

  const rows: Array<[string, number, number]> = [
    ['月总里程', r.totalMonthlyKm, expectKm],
    ['月能源消耗', r.totalEnergyQty, expectQty],
    ['能源总成本', r.totalEnergyCost, expectEnergyCost],
    ['月总过路费', r.totalToll, expectToll],
    ['Excel月里程', xlsxKm, expectKm],
    ['Excel能源成本', xlsxEnergyCost, expectEnergyCost],
    ['单趟能耗×趟次', perTripRollup, expectEnergyCost],
  ];

  let ok = true;
  const details = rows.map(([name, got, want]) => {
    const pass = approx(got, want);
    if (!pass) ok = false;
    return `${pass ? '✓' : '✗'} ${name}: 实际=${got.toFixed(2)} 期望=${want.toFixed(2)}`;
  });

  console.log(`${ok ? '✅' : '❌'} ${label}`);
  console.log(
    `   参数: 单边=${oneWay}km 趟次=${trips.toFixed(2)} 车数=${vc} 能耗=${cons}/100km 单价=${price}`
  );
  details.forEach((d) => console.log(`   ${d}`));
  console.log('');
  return ok;
}

let allOk = true;

// A 长途往返载货
const A = createDefaultScenario();
allOk = check('A 长途 · 往返都载货', A) && allOk;

// B 长途单向载货（仅去程）
allOk = check('B 长途 · 仅去程载货（返程空驶）', { ...A, longHaulReturnLoaded: false }) && allOk;

// C 短驳（历史数据 countEmptyReturn=false —— 修复前会漏算返程）
const C0 = createDefaultScenario({ mode: 'shuttle' });
allOk = check('C 短驳 · 历史数据(countEmptyReturn=false)', { ...C0, countEmptyReturn: false }) && allOk;

// D 短驳（countEmptyReturn=true）
allOk = check('D 短驳 · countEmptyReturn=true', { ...C0, countEmptyReturn: true }) && allOk;

// E 短驳自定义参数（自动过路费）
allOk =
  check('E 短驳 · 自定义(自动过路费)', {
    ...C0,
    countEmptyReturn: false,
    oneWayDistanceKm: 60,
    workDaysPerMonth: 26,
    roundTripDays: 0.5,
    vehicleCount: 8,
    energy: { ...C0.energy, consumptionPer100km: 8.5, unitPrice: 35 },
    toll: { ...C0.toll, autoCalc: true, ratePerKm: 3.099, exemptionPerTrip: 0 },
  }) && allOk;

console.log(allOk ? '🎉 全部通过：月总里程 = 单边 × 2 × 趟次 × 车数，能源成本口径一致' : '⚠️ 存在不一致项');
process.exit(allOk ? 0 : 1);
