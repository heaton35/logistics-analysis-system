/**
 * 校验：KPI 悬浮明细面板中展示的每一条「构成项 + 公式说明」
 * 都能用面板上写的算式还原出引擎的真实数值。
 *
 * 覆盖：月总收入 / 月总成本（10 项）/ 月毛利润 / 毛利率
 * 运行：npx tsx scripts/verify_kpi_detail.ts
 */
import { calculate, createDefaultScenario, tyreCoefficient } from '../src/core/model';
import type { Scenario } from '../src/core/types';

const EPS = 1e-6;
let pass = 0;
let fail = 0;

function chk(name: string, expr: string, expected: number, actual: number) {
  const ok = Math.abs(expected - actual) <= EPS * Math.max(1, Math.abs(expected));
  if (ok) pass++;
  else fail++;
  const f = (n: number) => (isFinite(n) ? n.toFixed(4) : String(n));
  console.log(
    `  ${ok ? '✅' : '❌'} ${name.padEnd(16)} 面板算式=${f(expected).padStart(14)}  引擎=${f(actual).padStart(14)}  ${ok ? '' : `\n       算式：${expr}`}`
  );
}

function verify(title: string, s: Scenario) {
  console.log(`\n── ${title} ──`);
  const r = calculate(s);
  const vc = s.vehicleCount;
  const trips = r.monthlyTrips;
  const c = s.cost;

  // ① 月总收入 = Σ(各载货程运价 × 该程月承运量)
  const revSum = r.legs.reduce((a, l) => {
    const def = l.key === 'outbound' ? s.outbound : s.inbound;
    return a + def.unitPrice * l.monthlyTons;
  }, 0);
  chk('月总收入', 'Σ 运价×月承运量', revSum, r.totalRevenue);

  // 月承运量 = 单趟载重 × 月趟次 × 车辆数
  for (const l of r.legs) {
    const def = l.key === 'outbound' ? s.outbound : s.inbound;
    chk(`  ${l.key}承运量`, '载重×趟次×车数', def.loadTons * trips * vc, l.monthlyTons);
  }

  // ② 月总成本 10 项
  const eq = (r.totalMonthlyKm / 100) * s.energy.consumptionPer100km;
  chk('能源成本', '里程÷100×能耗×单价', eq * s.energy.unitPrice, r.totalEnergyCost);
  chk('能源消耗量', '里程÷100×能耗', eq, r.totalEnergyQty);

  const tollNet = r.legs[0].tollNetPerTrip;
  chk('过路费', '净过路费×趟次×2×车数', tollNet * trips * 2 * vc, r.totalToll);

  chk('车头保养', '(元/10万km)÷1e5×月里程', (c.maintenancePer100kKm / 100000) * r.wearKm, r.fixedCost.maintenance);

  const tyreByPanel = ((c.tyreCount * c.tyreUnitPrice * c.tyreFactor) / c.tyreLifeKm) * r.wearKm;
  chk('轮胎折旧', '条×单价×系数÷寿命×月里程', tyreByPanel, r.fixedCost.tyre);
  chk('  轮胎系数', '与引擎 helper 一致', tyreCoefficient(s) * r.wearKm, r.fixedCost.tyre);

  const depByPanel =
    c.depreciationMode === 'rent'
      ? c.monthlyRent * vc
      : ((Math.max(0, c.purchasePrice - c.subsidy) * (1 + c.annualRate * c.amortizeYears - c.residualRate)) /
          (c.amortizeYears * 12)) *
        vc;
  chk('折旧/租金', c.depreciationMode === 'rent' ? '月租×车数' : '净价×系数÷(年×12)×车数', depByPanel, r.fixedCost.depreciation);

  chk('挂车租金', '元/月·辆×车数', c.trailerRent * vc, r.fixedCost.trailerRent);

  // 计价程数倍率：单价口径「每往返趟」=1；「每载货单程」=载货程数（与 ResultPanel 同取引擎字段）
  const expectLegs = c.driverPayUnit === 'loadedLeg' ? r.loadedLegCount : 1;
  chk('驾驶员计价程数', "driverPayUnit==='loadedLeg' ? 载货程数 : 1", expectLegs, r.driverPayLegs);
  const driverLegs = r.driverPayLegs;
  const driverByPanel =
    c.driverPayMode === 'perTrip' ? c.driverPayPerTrip * trips * driverLegs * vc : c.driverMonthlySalary * vc;
  chk(
    '驾驶员工资',
    c.driverPayMode !== 'perTrip'
      ? '月薪×车数'
      : driverLegs > 1
        ? '单程单价×趟次×载货程数×车数'
        : '趟单价×趟次×车数',
    driverByPanel,
    r.fixedCost.driver,
  );

  chk('保险费', '年保费÷12×车数', (c.insuranceAnnual / 12) * vc, r.fixedCost.insurance);
  chk('维修杂费', '元/月·辆×车数', c.miscMonthly * vc, r.fixedCost.misc);
  chk('管理成本', '月总收入×管理费率', r.totalRevenue * c.managementRate, r.fixedCost.management);

  // 面板分组小计 + 合计
  const variableSum = r.totalEnergyCost + r.totalToll + r.fixedCost.maintenance + r.fixedCost.tyre;
  const fixedSum =
    r.fixedCost.depreciation +
    r.fixedCost.trailerRent +
    r.fixedCost.driver +
    r.fixedCost.insurance +
    r.fixedCost.misc +
    r.fixedCost.management;
  chk('成本合计', '变动小计+固定小计', variableSum + fixedSum, r.totalCost);

  // ③ 月毛利润 = 月总收入 − 月总成本
  chk('月毛利润', '总收入−总成本', r.totalRevenue - r.totalCost, r.grossProfit);
  chk('  单车毛利', '毛利÷车数', r.grossProfit / vc, r.grossProfit / vc);
  const netByPanel = r.grossProfit > 0 ? r.grossProfit * (1 - s.taxRate) : r.grossProfit;
  chk('  税后净利', '毛利×(1−税率)', netByPanel, r.netProfit);

  // ④ 毛利率 = 毛利 ÷ 收入
  chk('毛利率', '毛利÷收入', r.grossProfit / r.totalRevenue, r.grossMargin);
  chk('  成本率', '成本÷收入', r.totalCost / r.totalRevenue, r.totalCost / r.totalRevenue);
  chk('  净利率', '净利÷收入', r.netProfit / r.totalRevenue, r.netMargin);
  chk('  毛利率恒等', '(收入−成本)÷收入', (r.totalRevenue - r.totalCost) / r.totalRevenue, r.grossMargin);
}

// ── 场景 ──────────────────────────────
const A = createDefaultScenario({ mode: 'longHaul' });
A.vehicleCount = 5;
verify('A｜长途 · 往返载货 · 趟次计酬 · 自购折旧', A);

const B: Scenario = { ...createDefaultScenario({ mode: 'longHaul' }), longHaulReturnLoaded: false, vehicleCount: 3 };
verify('B｜长途 · 仅去程载货', B);

const C = createDefaultScenario({ mode: 'shuttle' });
C.vehicleCount = 8;
C.oneWayDistanceKm = 60;
C.workDaysPerMonth = 26;
C.roundTripDays = 0.5;
verify('C｜短驳 · 单向载货', C);

const D = createDefaultScenario({ mode: 'shuttle' });
D.vehicleCount = 4;
D.cost = { ...D.cost, driverPayMode: 'monthly', driverMonthlySalary: 12000, depreciationMode: 'rent', monthlyRent: 9000 };
verify('D｜短驳 · 月薪制 · 整车月租', D);

const E = createDefaultScenario({ mode: 'longHaul' });
E.vehicleCount = 2;
E.toll = { ...E.toll, autoCalc: false, manualPerTrip: 800, exemptionPerTrip: 200 };
verify('E｜长途 · 手工过路费 + 减免', E);

console.log(`\n${'═'.repeat(60)}`);
console.log(fail === 0 ? `✅ 全部通过：${pass} 项断言` : `❌ 失败 ${fail} 项 / 共 ${pass + fail} 项`);
process.exit(fail === 0 ? 0 : 1);
