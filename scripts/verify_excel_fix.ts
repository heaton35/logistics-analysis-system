import { calculate, createDefaultScenario } from '../src/core/model';
import type { Scenario } from '../src/core/types';

function approx(a: number, b: number) {
  return Math.abs(a - b) < 1e-9;
}

function check(label: string, s: Scenario) {
  const r = calculate(s);
  const isLong = s.mode === 'longHaul';
  const returnLoaded = isLong && s.longHaulReturnLoaded !== false;
  const oneWay = s.oneWayDistanceKm;

  // ---- 复刻 Excel：运单价(吨公里) C 列 ----
  const priceDiv = isLong ? (returnLoaded ? 1 : 2) : 2;
  const excelC = s.outbound.unitPrice / (oneWay * priceDiv);
  const modelC = r.legs[0].pricePerTonKm;

  // ---- 复刻 Excel：平均运单价（简单均值）----
  const dCargo = returnLoaded;
  const excelD = dCargo ? s.inbound.unitPrice / oneWay : 0;
  const excelAvg = dCargo ? (excelC + excelD) / 2 : excelC;
  const modelAvg = r.avgPricePerTonKm;

  const ok1 = approx(excelC, modelC);
  const ok2 = approx(excelAvg, modelAvg);
  console.log(
    `${ok1 && ok2 ? '✅' : '❌'} ${label.padEnd(26)} | 运单价 C: xlsx=${excelC.toFixed(4)} ui=${modelC.toFixed(4)} ${
      ok1 ? '一致' : '差'
    } | 平均: xlsx=${excelAvg.toFixed(4)} ui=${modelAvg.toFixed(4)} ${ok2 ? '一致' : '差'}`
  );
  return ok1 && ok2;
}

let allOk = true;

// A 长途往返载货（默认预设）
const A = createDefaultScenario();
allOk = check('A 长途往返载货', A) && allOk;

// B 长途单向载货（仅去程）
allOk = check('B 长途单向载货', { ...A, longHaulReturnLoaded: false }) && allOk;

// C 短驳（不计返空）
const C0 = createDefaultScenario({ mode: 'shuttle' });
allOk = check('C 短驳(不计返空)', C0) && allOk;

// D 短驳（计入返空）
allOk = check('D 短驳(计入返空)', { ...C0, countEmptyReturn: true }) && allOk;

// E 边界：0 车辆 / 0 距离（不应崩溃，值有限）
const E = { ...A, vehicleCount: 0, oneWayDistanceKm: 0, longHaulReturnLoaded: false };
const rE = calculate(E);
const eOk = Number.isFinite(rE.avgPricePerTonKm) && Number.isFinite(rE.netProfit) && Number.isFinite(rE.breakEven.breakEvenTrips);
console.log(`${eOk ? '✅' : '❌'} E 退化输入(0车/0距)  | 运单价=${rE.avgPricePerTonKm} 净利=${rE.netProfit} 保本趟次=${rE.breakEven.breakEvenTrips}`);
allOk = eOk && allOk;

console.log(allOk ? '\n=== 全部一致：Excel 公式与引擎口径已对齐 ===' : '\n=== 存在不一致，需复查 ===');
process.exit(allOk ? 0 : 1);
