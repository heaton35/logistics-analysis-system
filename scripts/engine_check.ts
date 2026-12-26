/**
 * 运算引擎系统化校验（纯数值，无 DOM）
 * 目标：用真实 calculate() 跑多类场景，核对指标口径，
 *       并重点验证「Excel 导出公式」与「UI 模型」是否一致。
 */
import {
  calculate,
  createDefaultScenario,
  switchEnergy,
  sensitivity,
} from '../src/core/model';
import type { Scenario } from '../src/core/types';

const EPS = 1e-6;
const out: string[] = [];
const log = (s: string) => out.push(s);
const approx = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

function fmt(n: number, d = 2) {
  if (!isFinite(n)) return String(n);
  return n.toLocaleString('zh-CN', { maximumFractionDigits: d, minimumFractionDigits: d });
}

// 复刻 excelClient 的运单价(吨公里) 公式
function excelPricePerTonKm(s: Scenario): number {
  const isLong = s.mode === 'longHaul';
  const priceDiv = isLong ? 1 : 2; // 注意：未考虑 longHaulReturnLoaded
  const denom = s.oneWayDistanceKm * priceDiv;
  return denom === 0 ? 0 : s.outbound.unitPrice / denom;
}
// 复刻 excelClient 的平均运单价(avgTonKm) 公式
function excelAvgTonKm(s: Scenario): number {
  const r = calculate(s);
  const tonKm = r.legs.reduce((a, l) => a + l.monthlyTons * s.oneWayDistanceKm, 0);
  return tonKm === 0 ? 0 : r.totalRevenue / tonKm;
}

interface Case {
  name: string;
  build: () => Scenario;
}

const cases: Case[] = [
  {
    name: 'A. 长途往返载货（默认，returnLoaded=true，氢能）',
    build: () => createDefaultScenario(),
  },
  {
    name: 'B. 长途单向载货（returnLoaded=false，氢能）',
    build: () =>
      createDefaultScenario({ longHaulReturnLoaded: false }),
  },
  {
    name: 'C. 短驳倒运（shuttle，countEmptyReturn=false）',
    build: () =>
      createDefaultScenario({
        mode: 'shuttle',
        oneWayDistanceKm: 60,
        outbound: { key: 'outbound', routeName: '去程', cargoName: '焦炭', unitPrice: 45, loadTons: 32 },
        workDaysPerMonth: 30,
        roundTripDays: 1,
      }),
  },
  {
    name: 'D. 长途往返载货 + 去返运量不同（去32/返20 吨）',
    build: () =>
      createDefaultScenario({
        inbound: { key: 'inbound', routeName: '返程', cargoName: '铁矿石', unitPrice: 168, loadTons: 20 },
      }),
  },
];

log('══════════════════════════════════════════════════════════');
log(' 物流运营分析系统 · 运算引擎系统化校验');
log('══════════════════════════════════════════════════════════\n');

for (const c of cases) {
  const s = c.build();
  const r = calculate(s);
  const isLong = s.mode === 'longHaul';
  const returnLoaded = isLong && s.longHaulReturnLoaded !== false;

  log(`【${c.name}】`);
  log(`  mode=${s.mode} returnLoaded=${returnLoaded} 能源=${s.energy.type}`);
  log(`  月趟次=${fmt(r.monthlyTrips, 1)}  月里程=${fmt(r.totalMonthlyKm, 0)} km  月承运=${fmt(r.totalMonthlyTons, 0)} 吨`);
  log(`  月收入=${fmt(r.totalRevenue)}  能源=${fmt(r.totalEnergyCost)}  过路费=${fmt(r.totalToll)}  固定=${fmt(r.fixedCost.total)}`);
  log(`  总成本=${fmt(r.totalCost)}  毛利=${fmt(r.grossProfit)}  净利=${fmt(r.netProfit)}  单车净利=${fmt(r.netProfitPerVehicle)}`);
  log(`  毛利率=${(r.grossMargin * 100).toFixed(1)}%  净利率=${(r.netMargin * 100).toFixed(1)}%`);
  log(`  UI 运单价(吨公里) legs[0]=${fmt(r.legs[0].pricePerTonKm, 3)}  avg=${fmt(r.avgPricePerTonKm, 3)}`);

  // 关键校验 1：Excel 运单价公式 vs UI
  const excelP = excelPricePerTonKm(s);
  const uiP = r.legs[0].pricePerTonKm;
  const ratio = uiP !== 0 ? excelP / uiP : NaN;
  const mismatch = !approx(excelP, uiP, 0.0005);
  log(`  Excel 运单价(吨公里)=${fmt(excelP, 3)}  → 与UI比值=${isFinite(ratio) ? fmt(ratio, 2) : 'n/a'}  ${mismatch ? '❌ 不一致(>0.05%)' : '✅ 一致'}`);

  // 关键校验 2：Excel 平均运单价(avgTonKm) vs UI avgPricePerTonKm
  const excelAvg = excelAvgTonKm(s);
  const uiAvg = r.avgPricePerTonKm;
  const avgMismatch = !approx(excelAvg, uiAvg, 0.005);
  log(`  Excel 平均运单价=${fmt(excelAvg, 3)}  UI 平均运单价=${fmt(uiAvg, 3)}  ${avgMismatch ? '⚠️ 口径不同(加权 vs 简单均值)' : '✅ 一致'}`);

  // 校验 3：保本能源价 / 运价（UI 与 Excel 公式符号一致性）
  log(`  盈亏平衡运价=${fmt(r.breakEven.breakEvenUnitPrice)}  保本能源价=${fmt(r.breakEven.breakEvenEnergyPrice)}  安全边际=${r.breakEven.priceSafetyMargin.toFixed(1)}%`);

  log('');
}

// 多能源切换一致性
log('【E. 多能源切换 switchEnergy 一致性（本田→LNG→纯电）】');
const base = createDefaultScenario();
for (const t of ['hydrogen', 'lng', 'electric'] as const) {
  const sw = switchEnergy(base, t);
  const r = calculate(sw);
  log(`  ${t.padEnd(9)} 百公里能耗=${sw.energy.consumptionPer100km} 枪口价=${sw.energy.unitPrice} 购置净价=${fmt(sw.cost.purchasePrice - sw.cost.subsidy, 0)} 减免=${sw.toll.exemptionPerTrip} → 净利=${fmt(r.netProfit)}`);
}
log('');

// 敏感性扫描合理性
log('【F. 敏感性扫描 sanity（运价 ±40%，21 点）】');
const sp = sensitivity(createDefaultScenario(), 'unitPrice', 21, 0.4);
const np0 = sp[0].netProfit, npMid = sp[10].netProfit, np20 = sp[20].netProfit;
log(`  运价最低点净利=${fmt(np0)}  基准=${fmt(npMid)}  最高点=${fmt(np20)}  monotonic=${np0 <= npMid && npMid <= np20 ? '✅' : '❌'}`);
const anyNaN = sp.some((p) => !isFinite(p.netProfit));
log(`  存在 NaN/Inf=${anyNaN ? '❌' : '✅'}`);
log('');

// 边界：0 车辆 / 0 距离 / 0 单价
log('【G. 边界值（防 NaN/Inf）】');
const edge = createDefaultScenario({ vehicleCount: 0, oneWayDistanceKm: 0, outbound: { key: 'outbound', routeName: '去程', cargoName: '焦炭', unitPrice: 0, loadTons: 0 } });
const er = calculate(edge);
const allFinite = [er.netProfit, er.avgPricePerTonKm, er.costPerKm, er.breakEven.breakEvenEnergyPrice, er.breakEven.breakEvenTrips].every(isFinite);
log(`  vehicleCount=0/距离=0/单价=0 → 全部有限=${allFinite ? '✅' : '❌'}  (注意 breakEvenEnergyPrice=${er.breakEven.breakEvenEnergyPrice}, breakEvenTrips=${er.breakEven.breakEvenTrips})`);
log('');

log('══════════════════ 校验完成 ════════════════════');
console.log(out.join('\n'));
