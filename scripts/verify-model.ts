/**
 * 回归校验：把内置示例方案的测算结果与标准测算口径逐项比对
 * 运行：npx tsx scripts/verify-model.ts
 */
import { calculate } from '../src/core/model';
import { PRESET_SCENARIOS } from '../src/core/presets';

/** Excel 原表结果基准值 */
const EXPECTED: Record<string, Record<string, number>> = {
  preset_longhaul_h2: {
    月拉运趟次: 7.5,
    月承运总量: 480,
    月里程总量: 17490,
    月总收入: 105120,
    月能源总成本: 52470,
    月总过路费: 10500,
    月总固定成本: 40492.6,
    月总成本: 103462.6,
    月毛利润: 1657.4,
    净利润: 1325.91,
  },
  preset_longhaul_lng: {
    月拉运趟次: 7.5,
    月里程总量: 17100,
    月总收入: 105120,
    月能源总成本: 32165.1,
    月总过路费: 27000,
    月总固定成本: 36664.7,
    月总成本: 95829.8,
    净利润: 7432.16,
  },
  preset_shuttle_h2_hainan: {
    月拉运趟次: 60,
    月承运总量: 1920,
    月里程总量: 3960,
    月总收入: 67200,
    月能源总成本: 9504,
    月总过路费: 18000,
    月总固定成本: 33128.5,
    月总成本: 60632.5,
    净利润: 5253.98,
  },
  preset_shuttle_h2_haibowan: {
    月里程总量: 5160,
    月总收入: 86400,
    月能源总成本: 12384,
    月总过路费: 24000,
    月总固定成本: 35923.7,
    净利润: 11273.82,
  },
  preset_shuttle_ev_hainan: {
    月拉运趟次: 50,
    月里程总量: 3300,
    月总收入: 56000,
    月能源总成本: 4653,
    月总过路费: 15000,
    月总固定成本: 28603.6,
    净利润: 6194.69,
  },
};

let pass = 0;
let fail = 0;

for (const scenario of PRESET_SCENARIOS) {
  const r = calculate(scenario);
  const actual: Record<string, number> = {
    月拉运趟次: r.monthlyTrips,
    月承运总量: r.totalMonthlyTons,
    月里程总量: r.totalMonthlyKm,
    月总收入: r.totalRevenue,
    月能源总成本: r.totalEnergyCost,
    月总过路费: r.totalToll,
    月总固定成本: r.fixedCost.total,
    月总成本: r.totalCost,
    月毛利润: r.grossProfit,
    净利润: r.netProfit,
  };

  console.log(`\n===== ${scenario.projectName} =====`);
  const expected = EXPECTED[scenario.id] || {};
  for (const [k, exp] of Object.entries(expected)) {
    const act = actual[k];
    const diff = Math.abs(act - exp);
    const tol = Math.max(Math.abs(exp) * 0.001, 0.6);
    const ok = diff <= tol;
    ok ? pass++ : fail++;
    console.log(
      `${ok ? '  ✓' : '  ✗'} ${k.padEnd(8, '　')} 期望=${exp.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}  实际=${act.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}${ok ? '' : `  差异=${diff.toFixed(2)}`}`
    );
  }
  console.log(
    `  · 盈亏平衡运价 ${r.breakEven.breakEvenUnitPrice.toFixed(2)} 元/吨 | 保本能源价 ${r.breakEven.breakEvenEnergyPrice.toFixed(2)} | 运价安全边际 ${r.breakEven.priceSafetyMargin.toFixed(1)}%`
  );
}

console.log(`\n──────────────────────────────`);
console.log(`校验结果：通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail > 0 ? 1 : 0);
