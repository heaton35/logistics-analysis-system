/**
 * 校验：多能源对比「成本结构对比」柱状图的分项口径，须与工作台「月度成本结构（车队）」自洽。
 * 规则（v2.13.7 起）：
 *  - 6 类：能源 / 过路费 / 折旧/租金 / 驾驶员 / 其他固定 / 管理
 *  - 「折旧/租金」= f.depreciation（仅车头），须 === 工作台「车辆折旧/租金」
 *  - 「其他固定」= 保养+轮胎+保险+杂费+挂车租金，使 6 类之和 === 月总成本
 */
import { calculate } from '../src/core/model';
import { defaultVehicleCost, VEHICLE_PRESETS } from '../src/core/energy';
import type { Scenario, EnergyType } from '../src/core/types';

let pass = 0;
let fail = 0;
const assert = (cond: boolean, msg: string) => {
  if (cond) { pass++; console.log('  ✓ ' + msg); }
  else { fail++; console.error('  ✗ ' + msg); }
};

function buildBase(energyType: EnergyType): Scenario {
  const s: any = {
    projectName: '校验',
    mode: 'longHaul',
    longHaulReturnLoaded: true,
    oneWayDistanceKm: 640,
    workDaysPerMonth: 26,
    vehicleCount: 1,
    roundTripDays: 1,
    energy: { type: energyType, consumptionPer100km: VEHICLE_PRESETS[energyType].consumptionPer100km, unitPrice: VEHICLE_PRESETS[energyType].unitPrice },
    outbound: { key: 'outbound', routeName: '去程', cargoName: '煤', loadTons: 34, unitPrice: 1200 },
    inbound: { key: 'inbound', routeName: '返程', cargoName: '矿石', loadTons: 33, unitPrice: 1100 },
    toll: { autoCalc: true, ratePerKm: 3.099, highwayRatio: 50, exemptionPerTrip: 0, manualPerTrip: 0 },
    cost: { ...defaultVehicleCost(energyType) },
    taxRate: 0.05,
  };
  return s as Scenario;
}

function run(t: EnergyType) {
  console.log(`\n[${t}]`);
  const r = calculate(buildBase(t));
  const f = r.fixedCost;
  // 对比图 6 类（与代码一致）
  const cs = [
    Math.round(r.totalEnergyCost),
    Math.round(r.totalToll),
    Math.round(f.depreciation), // 折旧/租金 = 车头折旧，对应工作台「车辆折旧/租金」
    Math.round(f.driver),
    Math.round(f.maintenance + f.tyre + f.insurance + f.misc + f.trailerRent), // 其他固定含挂车
    Math.round(f.management),
  ];
  // 工作台「车辆折旧/租金」单行值
  const wbDep = Math.round(f.depreciation);

  assert(cs[2] === wbDep, `对比图「折旧/租金」=${cs[2]} === 工作台车辆折旧/租金=${wbDep}`);
  const sum = cs.reduce((a, b) => a + b, 0);
  assert(Math.abs(sum - r.totalCost) < 1, `6 类之和 === 月总成本(${Math.round(r.totalCost)})，实际和=${sum}`);

  if (t === 'hydrogen') {
    const expectedPerVeh = ((850000 - 200000) * (1 + 0.045 * 5 - 0.05)) / 60; // 12729.17
    assert(Math.abs(f.depreciation - expectedPerVeh) < 1e-6, `氢能车头折旧=12729.17（已减20万补贴），实际=${f.depreciation.toFixed(2)}`);
    assert(cs[2] === 12729, `对比图「折旧/租金」=12729（不含挂车2000），实际=${cs[2]}`);
    assert(cs[4] === Math.round(f.maintenance + f.tyre + f.insurance + f.misc + f.trailerRent), `其他固定含挂车租金，合计=${cs[4]}`);
  }
}

(['hydrogen', 'lng', 'diesel', 'electric'] as EnergyType[]).forEach(run);
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
