/**
 * Excel 导出（前端版）—— 生成与原《物流业务测算分析表》同构的 xlsx
 * 所有派生数值单元格写入真实 Excel 公式，导出后可在 Excel 中继续联动调参。
 * 使用 ExcelJS 浏览器版（Vite 已按 package.json 的 browser 字段解析），
 * 通过 workbook.xlsx.writeBuffer() 生成 ArrayBuffer，再以下载方式落盘。
 *
 * 行号通过 ROW_KEYS 符号表动态解析，避免手写行号错位。
 */
import ExcelJS from 'exceljs';
import type { Scenario } from '../core/types';
import { calculate } from '../core/model';
import { ENERGY_META } from '../core/energy';
import { modeLabel } from '../utils/modeLabel';

const MONEY = '#,##0.00';
const NUM1 = '#,##0.0';
const NUM3 = '0.000';
const PCT = '0.0%';

const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } } as const;
const FILL_GROUP = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7EFF9' } } as const;
const FILL_INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7E6' } } as const;
const FILL_RESULT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF7F0' } } as const;

const BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FFBFBFBF' } },
  left: { style: 'thin' as const, color: { argb: 'FFBFBFBF' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFBFBFBF' } },
  right: { style: 'thin' as const, color: { argb: 'FFBFBFBF' } },
};

const ROW_KEYS = [
  'vehicleCount', 'workDays', 'cycle', 'route', 'cargo', 'distance', 'unitPrice', 'loadTons',
  'pricePerTonKm', 'trips', 'tons', 'km', 'revenue',
  'consumption', 'energyPrice', 'energyQty', 'energyPerTrip', 'energyCost',
  'tollRate', 'highwayRatio', 'tollGross', 'tollExempt', 'tollNet', 'tollMonthly',
  'purchase', 'subsidy', 'years', 'depreciation', 'trailer',
  'maintRate', 'maintenance',
  'tyreCount', 'tyrePrice', 'tyreLife', 'tyreFactor', 'tyreCoef', 'tyre',
  'misc', 'driverRate', 'driver', 'insuranceYear', 'insurance', 'management', 'fixedTotal',
  'totalRevenue', 'totalCost', 'grossProfit', 'taxRate', 'netProfit', 'netPerVehicle',
  'grossMargin', 'netMargin', 'costPerKm', 'avgTonKm', 'bePrice', 'beEnergy', 'safety',
] as const;

type RowKey = (typeof ROW_KEYS)[number];
const R = (k: RowKey): number => ROW_KEYS.indexOf(k) + 2;
const C = (k: RowKey): string => `C${R(k)}`;
const D = (k: RowKey): string => `D${R(k)}`;

function buildScenarioSheet(wb: ExcelJS.Workbook, scenario: Scenario, sheetName: string) {
  const s = scenario;
  const r = calculate(s);
  const meta = ENERGY_META[s.energy.type];
  const isLong = s.mode === 'longHaul';
  const returnLoaded = isLong && s.longHaulReturnLoaded !== false;
  // 行程里程倍数（与 core/model.ts 的 runMultiplier 单一口径）：
  //  - 长途：去/返分列（C/D 两列），每列各 1×单边，合计 2×单边 → runMul=1
  //  - 短驳：只有一个载货程（C 列），返程空驶并入 C 列 → runMul=2
  // 两种情况下「月总里程 = 单边 × 2 × 趟次 × 车辆数」均成立。
  const runMul = isLong ? 1 : 2;
  // 驾驶员计价程数倍率（与 core/model.ts 的 driverPayLegs 单一口径）：
  //  - 单价按「每往返趟」计（默认）→ 1；
  //  - 单价按「每载货单程」计 → 载货程数（长途往返载货 2；长途/短驳单程载货 1）。
  const legCount = r.driverPayLegs;
  const perLegPay = s.cost.driverPayUnit === 'loadedLeg';
  const unit = meta.unit;
  const mr = s.cost.managementRate;
  const VC = '$C$' + R('vehicleCount');

  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }],
  });
  ws.columns = [{ width: 10 }, { width: 22 }, { width: 15 }, { width: 15 }, { width: 62 }];

  const colD = isLong ? (returnLoaded ? '返程' : '返程（空驶）') : '返空程';
  const head = ws.addRow(['类别', '项目', isLong ? '去程' : '载货程', colD, '公式与口径说明']);
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    c.fill = FILL_HEADER as any;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = BORDER;
  });
  head.height = 24;

  interface RowDef {
    key: RowKey;
    group?: string;
    label: string;
    c?: string | number;
    d?: string | number;
    note?: string;
    fmt?: string;
    kind?: 'input' | 'calc' | 'result';
  }

  // dTravel：D 列是否体现「返程行程成本」（长途车总要开回，故恒为 true；短驳返空成本在 C 列 runMul 中体现，D 列为 0）
  const dTravel = isLong;
  // dCargo：D 列是否体现「返程货收入」（仅长途「往返载货」时为 true；长途/短驳「单程载货」时返程无货，收入类字段为 0）
  const dCargo = returnLoaded;
  // 与 core/model.ts 的 priceDistance 保持单一口径：
  //   长途（往返载货） -> 单价 ÷ 单边运距（priceDiv=1）
  //   长途（单程载货）/ 短驳 -> 单价 ÷（单边运距 × 2）（priceDiv=2）
  const priceDiv = isLong ? (returnLoaded ? 1 : 2) : 2;

  // 平均运单价（与 core/model.ts 的 avgPricePerTonKm 保持单一口径：各载货程吨公里价简单均值）
  const avgTonKmFormula = dCargo
    ? `=IF((${C('pricePerTonKm')}+${D('pricePerTonKm')})=0,0,(${C('pricePerTonKm')}+${D('pricePerTonKm')})/2)`
    : `=${C('pricePerTonKm')}`;

  const defs: RowDef[] = [
    { key: 'vehicleCount', group: '业务\n基础\n数据', label: '投入车辆数量', c: s.vehicleCount, note: '辆', fmt: '0', kind: 'input' },
    { key: 'workDays', label: '月作业天数', c: s.workDaysPerMonth, note: '天/月（运营天数）', fmt: NUM1, kind: 'input' },
    { key: 'cycle', label: '往返1趟周期', c: s.roundTripDays, note: '天', fmt: NUM1, kind: 'input' },
    { key: 'route', label: '线路', c: s.outbound.routeName, d: dCargo ? s.inbound.routeName : '返程空驶', note: `${s.origin || '—'} → ${s.destination || '—'}` },
    { key: 'cargo', label: '货物类型', c: s.outbound.cargoName, d: dCargo ? s.inbound.cargoName : '—' },
    { key: 'distance', label: '单边运距', c: s.oneWayDistanceKm, d: dTravel ? s.oneWayDistanceKm : 0, note: '公里（高德货车路径规划自动获取）', fmt: NUM1, kind: 'input' },
    { key: 'unitPrice', label: '运输平均单价', c: s.outbound.unitPrice, d: dCargo ? s.inbound.unitPrice : 0, note: '元/吨', fmt: MONEY, kind: 'input' },
    { key: 'loadTons', label: '单趟运输量', c: s.outbound.loadTons, d: dCargo ? s.inbound.loadTons : 0, note: '吨（标载）', fmt: NUM1, kind: 'input' },
    {
      key: 'pricePerTonKm', label: '运单价（吨公里）',
      c: `=IF(${C('distance')}*${priceDiv}=0,0,${C('unitPrice')}/(${C('distance')}*${priceDiv}))`,
      d: dCargo ? `=IF(${D('distance')}=0,0,${D('unitPrice')}/${D('distance')})` : 0,
      note: isLong
        ? returnLoaded
          ? '元/吨公里 = 单价 ÷ 单边运距（去返分别计价）'
          : '元/吨公里 = 单价 ÷（单边运距 × 2），返程空驶里程摊薄'
        : '元/吨公里 = 单价 ÷（单边运距 × 2），返程空驶里程摊薄',
      fmt: NUM3, kind: 'calc',
    },
    { key: 'trips', label: '月拉运趟次', c: `=IF(${C('cycle')}=0,0,${C('workDays')}/${C('cycle')})`, d: dTravel ? `=${C('trips')}` : 0, note: '趟 = 月作业天数 ÷ 往返周期', fmt: NUM1, kind: 'calc' },
    { key: 'tons', label: '月承运总量', c: `=${C('loadTons')}*${C('trips')}*${VC}`, d: dCargo ? `=${D('loadTons')}*${C('trips')}*${VC}` : 0, note: '吨/月 = 单趟运量 × 月趟次 × 车辆数', fmt: NUM1, kind: 'calc' },
    {
      key: 'km', label: '月里程总量',
      c: `=${C('distance')}*${C('trips')}*${VC}*${runMul}`,
      d: dTravel ? `=${D('distance')}*${C('trips')}*${VC}` : 0,
      note: isLong
        ? '公里/月 = 单边运距 × 月趟次 × 车辆数（去/返分列，合计为往返里程）'
        : '公里/月 = 单边运距 × 2 × 月趟次 × 车辆数（含返程空驶里程）',
      fmt: NUM1, kind: 'calc',
    },
    { key: 'revenue', label: '月结算运费', c: `=${C('unitPrice')}*${C('tons')}`, d: dCargo ? `=${D('unitPrice')}*${D('tons')}` : 0, note: '元/月 = 单价 × 月承运总量', fmt: MONEY, kind: 'calc' },

    { key: 'consumption', group: '能源\n成本', label: '百公里能耗', c: s.energy.consumptionPer100km, d: dTravel ? s.energy.consumptionPer100km : 0, note: `${meta.consumptionUnit}（${meta.label}）`, fmt: NUM1, kind: 'input' },
    { key: 'energyPrice', label: '能源枪口价', c: s.energy.unitPrice, d: dTravel ? s.energy.unitPrice : 0, note: `元/${unit}`, fmt: MONEY, kind: 'input' },
    { key: 'energyQty', label: '月能源消耗量', c: `=${C('km')}*${C('consumption')}/100`, d: dTravel ? `=${D('km')}*${D('consumption')}/100` : 0, note: `${unit}/月 = 月里程 × 百公里能耗 ÷ 100`, fmt: NUM1, kind: 'calc' },
    { key: 'energyPerTrip', label: '单趟能源成本', c: `=${C('distance')}*${runMul}*${C('consumption')}*${C('energyPrice')}/100`, d: dTravel ? `=${D('distance')}*${D('consumption')}*${D('energyPrice')}/100` : 0, note: isLong ? '元/趟（去/返分列）' : '元/趟 = 单边运距 × 2 × 百公里能耗 × 枪口价 ÷ 100', fmt: MONEY, kind: 'calc' },
    { key: 'energyCost', label: '月能源总成本', c: `=${C('energyQty')}*${C('energyPrice')}`, d: dTravel ? `=${D('energyQty')}*${D('energyPrice')}` : 0, note: '元/月', fmt: MONEY, kind: 'calc' },

    { key: 'tollRate', group: '过路费', label: '六轴货车费率', c: s.toll.ratePerKm, note: '元/公里（六轴货车通行费标准）', fmt: NUM3, kind: 'input' },
    { key: 'highwayRatio', label: '高速路比例', c: s.toll.highwayRatio ?? 50, note: '%：高速收费路段占单边里程比例', fmt: NUM1, kind: 'input' },
    {
      key: 'tollGross', label: '单趟过路费',
      c: s.toll.autoCalc ? `=${C('distance')}*${C('tollRate')}*${C('highwayRatio')}/100` : s.toll.manualPerTrip,
      d: dTravel ? (s.toll.autoCalc ? `=${D('distance')}*$C$${R('tollRate')}*${D('highwayRatio')}/100` : s.toll.manualPerTrip) : 0,
      note: s.toll.autoCalc ? '元/趟 = 单边运距 × 六轴费率 × 高速路比例%' : '元/趟（按实测值手工填写）',
      fmt: MONEY, kind: s.toll.autoCalc ? 'calc' : 'input',
    },
    { key: 'tollExempt', label: '过路费减免', c: s.toll.exemptionPerTrip, d: dTravel ? s.toll.exemptionPerTrip : 0, note: meta.tollExemptEligible ? '元/趟：氢能车凭 ETC，天津/山西路段全额免收，宁夏路段 95 折' : '元/趟：该能源类型暂无通行费减免政策', fmt: MONEY, kind: 'input' },
    { key: 'tollNet', label: '单趟净过路费', c: `=MAX(0,${C('tollGross')}-${C('tollExempt')})`, d: dTravel ? `=MAX(0,${D('tollGross')}-${D('tollExempt')})` : 0, note: '元/趟 = 单趟过路费 − 减免额', fmt: MONEY, kind: 'calc' },
    { key: 'tollMonthly', label: '月总过路费', c: `=${C('tollNet')}*${C('trips')}*${VC}*${runMul}`, d: dTravel ? `=${D('tollNet')}*${C('trips')}*${VC}` : 0, note: '元/月', fmt: MONEY, kind: 'calc' },

    { key: 'purchase', group: '车辆\n及\n人员\n成本', label: '车辆购置金额', c: s.cost.purchasePrice, note: '元/辆（含税裸价）', fmt: MONEY, kind: 'input' },
    { key: 'subsidy', label: '购置补贴金额', c: s.cost.subsidy, note: meta.tollExemptEligible ? '元/辆（氢能车购置补贴）' : '元/辆', fmt: MONEY, kind: 'input' },
    { key: 'years', label: '分摊年限', c: s.cost.amortizeYears, note: '年（默认 5 年）', fmt: '0', kind: 'input' },
    {
      key: 'depreciation',
      label: s.cost.depreciationMode === 'rent' ? '车辆月租金' : '车辆月折旧',
      c: s.cost.depreciationMode === 'rent'
        ? s.cost.monthlyRent
        : `=(${C('purchase')}-${C('subsidy')})*(1+${s.cost.annualRate}*${C('years')}-${s.cost.residualRate})/(${C('years')}*12)`,
      note: s.cost.depreciationMode === 'rent'
        ? '元/月/辆（整车租赁模式）'
        : `元/月/辆 =（购置金额−补贴）×（1+${(s.cost.annualRate * 100).toFixed(1)}%×年限−${(s.cost.residualRate * 100).toFixed(0)}%残值）÷（年限×12）`,
      fmt: MONEY, kind: s.cost.depreciationMode === 'rent' ? 'input' : 'calc',
    },
    { key: 'trailer', label: '挂车租金', c: s.cost.trailerRent, note: '元/月/辆', fmt: MONEY, kind: 'input' },
    { key: 'maintRate', label: '每10万公里保养费', c: s.cost.maintenancePer100kKm, note: '元 / 10 万公里（可调）', fmt: MONEY, kind: 'input' },
    { key: 'maintenance', label: '车头保养费', c: `=(${C('maintRate')}/100000)*(${C('km')}+${D('km')})`, note: '元/月 = 保养费率 ÷ 10 万公里 × 月总里程', fmt: MONEY, kind: 'calc' },
    { key: 'tyreCount', label: '轮胎总条数', c: s.cost.tyreCount, note: '条（牵引头 + 挂车，可调）', fmt: NUM1, kind: 'input' },
    { key: 'tyrePrice', label: '单条轮胎成本', c: s.cost.tyreUnitPrice, note: '元/条（可调）', fmt: MONEY, kind: 'input' },
    { key: 'tyreLife', label: '轮胎极限里程', c: s.cost.tyreLifeKm, note: '公里（可调）', fmt: NUM1, kind: 'input' },
    { key: 'tyreFactor', label: '轮胎折损系数', c: s.cost.tyreFactor, note: '折损修正（可调）', fmt: NUM3, kind: 'input' },
    { key: 'tyreCoef', label: '轮胎损耗系数', c: `=${C('tyreCount')}*${C('tyrePrice')}*${C('tyreFactor')}/${C('tyreLife')}`, note: '元/公里 = 条数 × 单价 × 折损系数 ÷ 极限里程', fmt: NUM3, kind: 'calc' },
    { key: 'tyre', label: '每月轮胎折旧', c: `=${C('tyreCoef')}*(${C('km')}+${D('km')})`, note: '元/月 = 损耗系数 × 月总里程', fmt: MONEY, kind: 'calc' },
    { key: 'misc', label: '维修/救援/杂费', c: s.cost.miscMonthly, note: '元/月/辆', fmt: MONEY, kind: 'input' },
    {
      key: 'driverRate',
      label: s.cost.driverPayMode !== 'perTrip' ? '驾驶员月薪' : perLegPay ? '驾驶员单程单价' : '驾驶员趟单价',
      c: s.cost.driverPayMode === 'perTrip' ? s.cost.driverPayPerTrip : s.cost.driverMonthlySalary,
      note: s.cost.driverPayMode !== 'perTrip'
        ? '元/月/辆（可调）'
        : perLegPay ? '元/载货单程（可调）' : '元/往返趟（可调，一趟 = 去 + 回）',
      fmt: MONEY, kind: 'input',
    },
    {
      key: 'driver', label: '驾驶员工资',
      c: s.cost.driverPayMode === 'perTrip'
        ? (legCount === 1 ? `=${C('driverRate')}*${C('trips')}` : `=${C('driverRate')}*${C('trips')}*${legCount}`)
        : `=${C('driverRate')}`,
      note: s.cost.driverPayMode !== 'perTrip'
        ? '元/月/辆（固定月薪制）'
        : perLegPay
          ? `元/月/辆 = 单程单价 × 月趟次 × ${legCount} 个载货程（趟计月结）`
          : '元/月/辆 = 趟单价 × 月趟次（趟计月结，单价已含往返）',
      fmt: MONEY, kind: 'calc',
    },
    { key: 'insuranceYear', label: '年保险费', c: s.cost.insuranceAnnual, note: '元/年/辆（可调）', fmt: MONEY, kind: 'input' },
    { key: 'insurance', label: '保险费', c: `=${C('insuranceYear')}/12`, note: '元/月/辆 = 年保费 ÷ 12', fmt: MONEY, kind: 'calc' },
    { key: 'management', label: `管理成本（${(mr * 100).toFixed(0)}个点）`, c: `=(${C('revenue')}+${D('revenue')})*${mr}`, note: '元/月 = 月总收入 × 管理费率', fmt: MONEY, kind: 'calc' },
    {
      key: 'fixedTotal', label: '月总固定成本',
      c: `=(${C('depreciation')}+${C('trailer')}+${C('misc')}+${C('driver')}+${C('insurance')})*${VC}+${C('maintenance')}+${C('tyre')}+${C('management')}`,
      note: '元/月 =（折旧+挂车+杂费+驾驶员+保险）× 车辆数 + 保养 + 轮胎 + 管理成本',
      fmt: MONEY, kind: 'result',
    },

    { key: 'totalRevenue', group: '利润\n测算', label: '月总收入', c: `=${C('revenue')}+${D('revenue')}`, note: '元/月', fmt: MONEY, kind: 'result' },
    { key: 'totalCost', label: '月总成本', c: `=${C('energyCost')}+${D('energyCost')}+${C('tollMonthly')}+${D('tollMonthly')}+${C('fixedTotal')}`, note: '元/月 = 能源 + 过路费 + 固定成本', fmt: MONEY, kind: 'result' },
    { key: 'grossProfit', label: '月毛利润', c: `=${C('totalRevenue')}-${C('totalCost')}`, note: '元/月', fmt: MONEY, kind: 'result' },
    { key: 'taxRate', label: '综合所得税税率', c: s.taxRate, note: '税务优化后综合税率', fmt: PCT, kind: 'input' },
    { key: 'netProfit', label: '月净利润', c: `=IF(${C('grossProfit')}>0,${C('grossProfit')}*(1-${C('taxRate')}),${C('grossProfit')})`, note: '元/月（车队合计，亏损不计税）', fmt: MONEY, kind: 'result' },
    { key: 'netPerVehicle', label: '单车月净利润', c: `=IF(${VC}=0,0,${C('netProfit')}/${VC})`, note: '元/月/辆', fmt: MONEY, kind: 'result' },

    { key: 'grossMargin', group: '关键\n指标', label: '毛利率', c: `=IF(${C('totalRevenue')}=0,0,${C('grossProfit')}/${C('totalRevenue')})`, note: '月毛利润 ÷ 月总收入', fmt: PCT, kind: 'result' },
    { key: 'netMargin', label: '净利率', c: `=IF(${C('totalRevenue')}=0,0,${C('netProfit')}/${C('totalRevenue')})`, note: '月净利润 ÷ 月总收入', fmt: PCT, kind: 'result' },
    { key: 'costPerKm', label: '单公里成本', c: `=IF((${C('km')}+${D('km')})=0,0,${C('totalCost')}/(${C('km')}+${D('km')}))`, note: '元/公里', fmt: MONEY, kind: 'result' },
    { key: 'avgTonKm', label: '平均运单价', c: avgTonKmFormula, note: '元/吨公里 = 各载货程吨公里价简单均值（与系统测算口径一致）', fmt: NUM3, kind: 'result' },
    { key: 'bePrice', label: '盈亏平衡运价', c: `=IF(${C('totalRevenue')}=0,0,(${C('totalCost')}-${C('management')})/(${C('totalRevenue')}*(1-${mr}))*${C('unitPrice')})`, note: '元/吨：去程运价低于此值即亏损', fmt: MONEY, kind: 'result' },
    { key: 'beEnergy', label: '保本能源枪口价', c: `=IF((${C('energyQty')}+${D('energyQty')})=0,0,(${C('totalRevenue')}-${C('tollMonthly')}-${D('tollMonthly')}-${C('fixedTotal')})/(${C('energyQty')}+${D('energyQty')}))`, note: `元/${unit}：能源价高于此值即亏损`, fmt: MONEY, kind: 'result' },
    { key: 'safety', label: '运价安全边际', c: `=IF(${C('totalRevenue')}=0,0,1-(${C('totalCost')}-${C('management')})/(${C('totalRevenue')}*(1-${mr})))`, note: '运价可下浮空间（越大越抗风险）', fmt: PCT, kind: 'result' },
  ];

  defs.forEach((d, i) => {
    if (d.key !== ROW_KEYS[i]) throw new Error(`Excel 行定义顺序不一致：第 ${i} 项期望 ${ROW_KEYS[i]}，实际 ${d.key}`);
  });

  defs.forEach((def) => {
    const row = ws.addRow([def.group || '', def.label, def.c ?? '', def.d ?? '', def.note || '']);
    row.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.getCell(1).fill = FILL_GROUP as any;
    row.getCell(2).font = { size: 10 };
    row.getCell(2).alignment = { vertical: 'middle' };
    row.getCell(5).font = { size: 9, color: { argb: 'FF8A8A8A' } };
    row.getCell(5).alignment = { vertical: 'middle', wrapText: true };

    [3, 4].forEach((ci) => {
      const cell = row.getCell(ci);
      const v = cell.value;
      if (typeof v === 'string' && v.startsWith('=')) {
        cell.value = { formula: v.slice(1) } as ExcelJS.CellFormulaValue;
      }
      if (def.fmt && cell.value !== '' && cell.value !== null) cell.numFmt = def.fmt;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      if (def.kind === 'input') cell.fill = FILL_INPUT as any;
      if (def.kind === 'result') {
        cell.fill = FILL_RESULT as any;
        cell.font = { bold: true, size: 10 };
      }
    });
    row.eachCell((c) => (c.border = BORDER));
  });

  const groupRanges: Array<[number, number]> = [];
  let startRow = -1;
  defs.forEach((def, i) => {
    const rowNo = i + 2;
    if (def.group) {
      if (startRow > 0) groupRanges.push([startRow, rowNo - 1]);
      startRow = rowNo;
    }
  });
  if (startRow > 0) groupRanges.push([startRow, defs.length + 1]);
  groupRanges.forEach(([a, b]) => {
    if (b > a) ws.mergeCells(a, 1, b, 1);
  });

  ws.addRow([]);
  const snapRow = ws.addRow([
    '结论',
    '当前测算结果',
    `净利 ${Math.round(r.netProfit).toLocaleString('zh-CN')} 元/月`,
    `单车 ${Math.round(r.netProfitPerVehicle).toLocaleString('zh-CN')} 元/月`,
    s.remark || '',
  ]);
  snapRow.getCell(1).fill = FILL_GROUP as any;
  snapRow.getCell(1).font = { bold: true, color: { argb: 'FF1F4E79' } };
  snapRow.getCell(2).font = { bold: true, size: 10 };
  [3, 4].forEach((i) => {
    snapRow.getCell(i).font = { bold: true, size: 10, color: { argb: r.netProfit >= 0 ? 'FFC0392B' : 'FF1E8E3E' } };
    snapRow.getCell(i).alignment = { horizontal: 'right' };
  });
  snapRow.getCell(5).alignment = { wrapText: true, vertical: 'middle' };
  snapRow.eachCell((c) => (c.border = BORDER));

  return ws;
}

function buildCompareSheet(wb: ExcelJS.Workbook, scenarios: Scenario[]) {
  const ws = wb.addWorksheet('多能源对比', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
  const results = scenarios.map((s) => calculate(s));

  ws.columns = [{ width: 24 }, ...scenarios.map(() => ({ width: 22 }))];

  const title = ws.addRow(['对比维度', ...scenarios.map((s) => `${ENERGY_META[s.energy.type].label}\n${s.projectName}`)]);
  title.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = FILL_HEADER as any;
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = BORDER;
  });
  title.height = 40;

  const metrics: Array<[string, (i: number) => number | string, string?]> = [
    ['能源类型', (i) => ENERGY_META[scenarios[i].energy.type].label],
    ['百公里能耗', (i) => `${scenarios[i].energy.consumptionPer100km} ${ENERGY_META[scenarios[i].energy.type].consumptionUnit}`],
    ['能源枪口价', (i) => `${scenarios[i].energy.unitPrice} 元/${ENERGY_META[scenarios[i].energy.type].unit}`],
    ['车辆购置净价（元）', (i) => scenarios[i].cost.purchasePrice - scenarios[i].cost.subsidy, MONEY],
    ['过路费减免（元/趟）', (i) => scenarios[i].toll.exemptionPerTrip, MONEY],
    ['单边运距（公里）', (i) => scenarios[i].oneWayDistanceKm, NUM1],
    ['月拉运趟次', (i) => results[i].monthlyTrips, NUM1],
    ['月里程总量（公里）', (i) => results[i].totalMonthlyKm, NUM1],
    ['月承运总量（吨）', (i) => results[i].totalMonthlyTons, NUM1],
    ['月总收入（元）', (i) => results[i].totalRevenue, MONEY],
    ['月能源总成本（元）', (i) => results[i].totalEnergyCost, MONEY],
    ['月过路费（元）', (i) => results[i].totalToll, MONEY],
    ['月折旧/租金（元）', (i) => results[i].fixedCost.depreciation, MONEY],
    ['月驾驶员工资（元）', (i) => results[i].fixedCost.driver, MONEY],
    ['月固定成本合计（元）', (i) => results[i].fixedCost.total, MONEY],
    ['月总成本（元）', (i) => results[i].totalCost, MONEY],
    ['月毛利润（元）', (i) => results[i].grossProfit, MONEY],
    ['月净利润（元）', (i) => results[i].netProfit, MONEY],
    ['单车月净利润（元）', (i) => results[i].netProfitPerVehicle, MONEY],
    ['净利率', (i) => results[i].netMargin, PCT],
    ['单公里成本（元）', (i) => results[i].costPerKm, MONEY],
    ['盈亏平衡运价（元/吨）', (i) => results[i].breakEven.breakEvenUnitPrice, MONEY],
    ['运价安全边际', (i) => results[i].breakEven.priceSafetyMargin / 100, PCT],
  ];

  metrics.forEach(([label, fn, fmt]) => {
    const row = ws.addRow([label, ...scenarios.map((_, i) => fn(i))]);
    row.getCell(1).font = { bold: true, size: 10 };
    row.getCell(1).fill = FILL_GROUP as any;
    row.eachCell((c, i) => {
      c.border = BORDER;
      if (i > 1) {
        if (fmt) c.numFmt = fmt;
        c.alignment = { horizontal: 'right' };
        if (label.includes('净利润')) {
          const v = Number(c.value);
          c.font = { bold: true, color: { argb: v >= 0 ? 'FFC0392B' : 'FF1E8E3E' } };
        }
      }
    });
  });

  const best = results.reduce((a, b) => (b.netProfitPerVehicle > a.netProfitPerVehicle ? b : a), results[0]);
  const bestIdx = results.indexOf(best);
  ws.addRow([]);
  const conc = ws.addRow([
    '结论',
    `最优方案：${ENERGY_META[scenarios[bestIdx].energy.type].label}「${scenarios[bestIdx].projectName}」，单车月净利润 ${Math.round(best.netProfitPerVehicle).toLocaleString('zh-CN')} 元`,
  ]);
  conc.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  conc.getCell(1).fill = FILL_HEADER as any;
  conc.getCell(2).font = { bold: true, color: { argb: 'FFC0392B' } };
  if (scenarios.length >= 1) ws.mergeCells(conc.number, 2, conc.number, scenarios.length + 1);
  return ws;
}

function buildNoteSheet(wb: ExcelJS.Workbook) {
  const ws = wb.addWorksheet('计算口径说明');
  ws.columns = [{ width: 22 }, { width: 100 }];
  const head = ws.addRow(['计算项', '公式与口径']);
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = FILL_HEADER as any;
    c.border = BORDER;
  });

  const notes: Array<[string, string]> = [
    ['月拉运趟次', '月作业天数 ÷ 往返 1 趟周期'],
    ['月承运总量', '单趟运输量 × 月拉运趟次 × 投入车辆数'],
    ['月里程总量', '单边运距 × 2 × 月拉运趟次 × 投入车辆数（车辆必须返回起点，返程里程恒计入）。长途去/返各计一程；短驳单载货程按 2×单边计（去载 + 回空）'],
    ['月结算运费', '运输平均单价 × 月承运总量'],
    ['运单价（吨公里）', '长途（往返载货）：去/返单价分别 ÷ 单边运距后取均值；长途（单程载货）/ 短驳（单程载货）：单价 ÷（单边运距 × 2），返程空驶里程摊薄'],
    ['平均运单价', '各载货程「运单价（吨公里）」的简单均值：往返载货 =(去+返)/2，单向载货/短驳 = 唯一载货程的值'],
    ['单趟能源成本', '往返口径：单边运距 × 2 × 百公里能耗 × 能源枪口价 ÷ 100（长途去/返分列时每列各计 1×单边）'],
    ['月能源消耗量', '月里程总量 × 百公里能耗 ÷ 100'],
    ['月能源总成本', '月能源消耗量 × 能源枪口价'],
    ['单趟过路费', '自动模式：单边运距 × 六轴货车费率 × 高速路比例%（默认 50%）；手工模式：按实测值填写'],
    ['单趟净过路费', 'MAX(0, 单趟过路费 − 单趟减免额)。氢能车凭 ETC，天津/山西路段全额免收，宁夏路段 95 折'],
    ['车辆折旧', '（购置金额 − 补贴）×（1 + 年化利率 × 分摊年限 − 残值率）÷（分摊年限 × 12）'],
    ['车头保养费', '（每 10 万公里保养费 ÷ 100000）× 月里程总量'],
    ['轮胎损耗系数', '轮胎条数 × 单条成本 × 折损系数 ÷ 单条极限里程（元/公里）'],
    ['每月轮胎折旧', '轮胎损耗系数 × 月里程总量'],
    ['驾驶员工资', '趟计月结：单价口径「每往返趟」时 = 趟单价 × 月趟次；口径「每载货单程」时 = 单程单价 × 月趟次 × 载货程数（长途往返 2 程，长途单向 / 短驳 1 程）。或按固定月薪计'],
    ['管理成本', '月总收入 × 管理费率（默认 3 个点）'],
    ['月总固定成本', '（折旧 + 挂车租金 + 杂费 + 驾驶员工资 + 保险）× 车辆数 + 保养 + 轮胎 + 管理成本'],
    ['月总成本', '月能源总成本 + 月总过路费 + 月总固定成本'],
    ['月毛利润', '月总收入 − 月总成本'],
    ['月净利润', '毛利润 > 0 时按综合所得税率计税；亏损不计税'],
    ['盈亏平衡运价', '使净利润归零的运价 =（月总成本 − 管理成本）÷（月总收入 ×（1 − 管理费率））× 当前运价'],
    ['保本能源枪口价', '（月总收入 − 月总过路费 − 月总固定成本）÷ 月能源消耗量'],
    ['运价安全边际', '1 − 盈亏平衡运价 ÷ 当前运价，表示运价可下浮空间'],
    ['单元格配色', '浅黄底 = 可修改的输入项；浅绿底 = 关键结果；其余为中间计算过程'],
    ['数据来源', '通用物流测算口径，由「物流运营分析系统」自动生成'],
  ];
  notes.forEach(([a, b]) => {
    const row = ws.addRow([a, b]);
    row.getCell(1).font = { bold: true, size: 10 };
    row.getCell(1).fill = FILL_GROUP as any;
    row.getCell(2).alignment = { wrapText: true, vertical: 'middle' };
    row.eachCell((c) => (c.border = BORDER));
  });
  return ws;
}

function buildBusinessCompareSheet(wb: ExcelJS.Workbook, rows: Array<{ biz: Scenario; result: ReturnType<typeof calculate> }>) {
  // 业务为列、对比维度为行的横向对比表（结构清晰，便于查看分析）
  const ws = wb.addWorksheet('业务横向对比', { views: [{ state: 'frozen', xSplit: 1, ySplit: 2 }] });
  ws.columns = [{ width: 26 }, ...rows.map(() => ({ width: 24 }))];

  // 表头第 1 行：业务名称
  const head = ws.addRow(['对比维度', ...rows.map((r) => r.biz.projectName)]);
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    c.fill = FILL_HEADER as any;
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = BORDER;
  });
  // 表头第 2 行：能源类型 / 业务模式（副标题，便于区分同名业务）
  const sub = ws.addRow(['', ...rows.map((r) => `${ENERGY_META[r.biz.energy.type].label} · ${modeLabel(r.biz)}`)]);
  sub.eachCell((c, i) => {
    if (i === 1) {
      c.font = { bold: true, size: 10 };
      c.fill = FILL_GROUP as any;
      c.border = BORDER;
      return;
    }
    c.font = { size: 9, color: { argb: ENERGY_META[rows[i - 2].biz.energy.type].color.replace('#', 'FF') } };
    c.fill = FILL_GROUP as any;
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = BORDER;
  });
  head.height = 30;
  sub.height = 20;

  // 各维度对比指标（行 = 维度，列 = 业务）
  const metrics: Array<[string, (i: number) => number | string, string?]> = [
    ['投入车辆数（辆）', (i) => rows[i].biz.vehicleCount, NUM1],
    ['月作业天数（天）', (i) => rows[i].biz.workDaysPerMonth, NUM1],
    ['往返周期（天/趟）', (i) => rows[i].biz.roundTripDays, NUM1],
    ['单边运距（公里）', (i) => rows[i].biz.oneWayDistanceKm, NUM1],
    ['运输平均单价（元/吨）', (i) => rows[i].biz.outbound.unitPrice, MONEY],
    ['月拉运趟次', (i) => rows[i].result.monthlyTrips, NUM1],
    ['月里程总量（公里）', (i) => rows[i].result.totalMonthlyKm, NUM1],
    ['月承运总量（吨）', (i) => rows[i].result.totalMonthlyTons, NUM1],
    ['月总收入（元）', (i) => rows[i].result.totalRevenue, MONEY],
    ['月能源总成本（元）', (i) => rows[i].result.totalEnergyCost, MONEY],
    ['月过路费（元）', (i) => rows[i].result.totalToll, MONEY],
    ['月固定成本合计（元）', (i) => rows[i].result.fixedCost.total, MONEY],
    ['月总成本（元）', (i) => rows[i].result.totalCost, MONEY],
    ['月毛利润（元）', (i) => rows[i].result.grossProfit, MONEY],
    ['月净利润（元）', (i) => rows[i].result.netProfit, MONEY],
    ['单车月净利润（元）', (i) => rows[i].result.netProfitPerVehicle, MONEY],
    ['毛利率', (i) => rows[i].result.grossMargin, PCT],
    ['净利率', (i) => rows[i].result.netMargin, PCT],
    ['单公里成本（元）', (i) => rows[i].result.costPerKm, MONEY],
    ['单吨公里成本（元）', (i) => rows[i].result.costPerTonKm, NUM3],
    ['盈亏平衡运价（元/吨）', (i) => rows[i].result.breakEven.breakEvenUnitPrice, MONEY],
    ['运价安全边际', (i) => rows[i].result.breakEven.priceSafetyMargin, PCT],
  ];

  metrics.forEach(([label, fn, fmt]) => {
    const row = ws.addRow([label, ...rows.map((_, i) => fn(i))]);
    row.getCell(1).font = { bold: true, size: 10 };
    row.getCell(1).fill = FILL_GROUP as any;
    row.eachCell((c, i) => {
      c.border = BORDER;
      if (i > 1) {
        if (fmt) c.numFmt = fmt;
        c.alignment = { horizontal: 'right' };
        if (label.includes('净利润') || label.includes('毛利润')) {
          const v = Number(c.value);
          c.font = { bold: true, color: { argb: v >= 0 ? 'FFC0392B' : 'FF1E8E3E' } };
        }
      }
    });
  });

  // 综合最优（单车月净利最高）结论行
  const bestIdx = rows.reduce((a, b, i) => (b.result.netProfitPerVehicle > rows[a].result.netProfitPerVehicle ? i : a), 0);
  ws.addRow([]);
  const conc = ws.addRow([
    '结论',
    `综合最优：「${rows[bestIdx].biz.projectName}」（${ENERGY_META[rows[bestIdx].biz.energy.type].label}），单车月净利润 ${Math.round(
      rows[bestIdx].result.netProfitPerVehicle
    ).toLocaleString('zh-CN')} 元`,
  ]);
  conc.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  conc.getCell(1).fill = FILL_HEADER as any;
  conc.getCell(2).font = { bold: true, color: { argb: 'FFC0392B' } };
  if (rows.length >= 1) ws.mergeCells(conc.number, 2, conc.number, rows.length + 1);
  return ws;
}

/** 导出业务横向对比为 Excel（业务为列、维度为行，结构清晰便于分析） */
export async function exportBusinessCompareXlsx(
  rows: Array<{ biz: Scenario; result: ReturnType<typeof calculate> }>,
  fileName?: string
) {
  if (!rows || rows.length === 0) throw new Error('请至少选择一项业务进行对比');
  const wb = new ExcelJS.Workbook();
  wb.creator = '物流运营分析系统';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  buildBusinessCompareSheet(wb, rows);
  buildNoteSheet(wb);

  const buffer = await wb.xlsx.writeBuffer();
  const names = rows.map((r) => r.biz.projectName).join('+').slice(0, 40);
  const safeName = (fileName || `业务横向对比_${names}_${new Date().toISOString().slice(0, 10)}`).replace(/[\\/:*?"<>|]/g, '');
  const blob = new Blob([buffer as any], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/** 生成并下载 Excel（浏览器端） */
export async function exportScenariosXlsx(scenarios: Scenario[], fileName?: string) {
  if (!scenarios || scenarios.length === 0) throw new Error('缺少测算方案数据');
  const wb = new ExcelJS.Workbook();
  wb.creator = '物流运营分析系统';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  if (scenarios.length > 1) buildCompareSheet(wb, scenarios);

  const used = new Set<string>();
  scenarios.forEach((s, i) => {
    let name = `${ENERGY_META[s.energy.type]?.label || '方案'}-${s.projectName}`.replace(/[\\/*?:[\]]/g, '·').slice(0, 28);
    while (used.has(name)) name = `${name.slice(0, 26)}${i}`;
    used.add(name);
    buildScenarioSheet(wb, s, name);
  });

  buildNoteSheet(wb);

  const buffer = await wb.xlsx.writeBuffer();
  const safeName = (fileName || `物流运营测算_${new Date().toISOString().slice(0, 10)}`).replace(/[\\/:*?"<>|]/g, '');
  const blob = new Blob([buffer as any], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
