/**
 * 多能源对比分析 —— 同一业务场景，最多对比 4 种能源
 * 设计原则（用户明确约束）：
 *  - 对比必须在「同一基础条件」下进行：路线、过路费、司机工资、维修保养、轮胎、
 *    折旧模式与年限、管理费率、综合税率等固定成本因素，全部与工作台 scenario 保持一致；
 *  - 「能源专属项」按列分别（因动力类型而异）：百公里能耗、能源枪口价、各能源车型
 *    购置价、购置补贴、车辆保险、租金，以及「往返 1 趟周期（天/趟）」
 *    （不同补能方式的车辆补能时长不同，运营频率有差异，故按能源分别）；
 *    —— 注：补贴/保险与购置价同属车辆经济性参数，必须跟随各能源车型自身取值，
 *       否则折旧/租金会出现「高车价 + 工作台补贴」错配，导致成本结构不自洽；
 *  - 当前能源列直接绑定工作台 scenario（维护单一数据源），其余能源列用本地可编辑覆盖值。
 * 对应需求 7（多能源对比口径一致性增强）
 */
import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { Button, Checkbox, MessagePlugin } from 'tdesign-react';
import { DownloadIcon } from 'tdesign-icons-react';
import { useScenario } from '../store/ScenarioContext';
import { Card } from '../components/ui/Primitives';
import { energyColor, energyLabel } from '../components/ui/Primitives';
import { SlidersHorizontal, Car, BarChart3, PieChart, Table as TableIcon } from 'lucide-react';
import { NumField } from '../components/ui/NumField';
import { calculate } from '../core/model';
import { ENERGY_PRESETS, VEHICLE_PRESETS, ENERGY_ORDER } from '../core/energy';
import type { EnergyType, Scenario } from '../core/types';
import { api } from '../api/logistics';
import { yuan, num, pct, profitColor } from '../utils/format';

const ALL: EnergyType[] = ['hydrogen', 'lng', 'diesel', 'electric'];

type EnergyOv = Record<EnergyType, { consumption: number; price: number }>;
type VehicleOv = Record<EnergyType, { purchasePrice: number; monthlyRent: number; subsidy: number; insuranceAnnual: number }>;

/** 组合单个能源的对比方案：固定成本全部沿用工作台 scenario，仅能源专属项按覆盖值 */
function buildCompareScenario(
  base: Scenario,
  t: EnergyType,
  isCurrent: boolean,
  energyOv: EnergyOv,
  vehicleOv: VehicleOv,
  cycleOv: Record<EnergyType, number>
): Scenario {
  const energy = isCurrent
    ? base.energy
    : { type: t, consumptionPer100km: energyOv[t].consumption, unitPrice: energyOv[t].price };
  return {
    ...base,
    // 往返 1 趟周期按能源分别（补能时长差异导致运营频率不同）；当前能源沿用工作台
    roundTripDays: isCurrent ? base.roundTripDays : cycleOv[t],
    energy,
    cost: {
      ...base.cost,
      // 车辆经济性参数（购置价、补贴、保险）随各能源车型分别取值：
      //  - 当前能源：直接沿用工作台 scenario（维护单一数据源）；
      //  - 其余能源：用该能源自身的覆盖值，避免「高车价 + 工作台补贴」错配导致折旧不自洽。
      subsidy: isCurrent ? base.cost.subsidy : vehicleOv[t].subsidy,
      insuranceAnnual: isCurrent ? base.cost.insuranceAnnual : vehicleOv[t].insuranceAnnual,
      purchasePrice: isCurrent ? base.cost.purchasePrice : vehicleOv[t].purchasePrice,
      monthlyRent: isCurrent ? base.cost.monthlyRent : vehicleOv[t].monthlyRent,
    },
    // 过路费完全沿用工作台（含减免），保证「同一过路费条件」
    toll: base.toll,
  };
}

export function ComparePage() {
  const { scenario, compareTypes, setCompareTypes, update } = useScenario();
  const isLong = scenario.mode === 'longHaul';
  const isLease = scenario.cost.depreciationMode === 'rent';

  // 其余能源（非当前）的能源参数 / 车辆价：可编辑覆盖值，初始化自预设
  const [energyOv, setEnergyOv] = useState<EnergyOv>(() => {
    const o = {} as EnergyOv;
    for (const t of ENERGY_ORDER)
      o[t] = { consumption: ENERGY_PRESETS[t].consumptionPer100km, price: ENERGY_PRESETS[t].unitPrice };
    return o;
  });
  const [vehicleOv, setVehicleOv] = useState<VehicleOv>(() => {
    const o = {} as VehicleOv;
    for (const t of ENERGY_ORDER)
      o[t] = {
        purchasePrice: VEHICLE_PRESETS[t].purchasePrice,
        monthlyRent: scenario.cost.monthlyRent,
        subsidy: VEHICLE_PRESETS[t].subsidy,
        insuranceAnnual: VEHICLE_PRESETS[t].insuranceAnnual,
      };
    return o;
  });
  // 往返 1 趟周期（天/趟）：不同补能方式的车辆补能时长不同，运营频率有差异，故按能源分别、可编辑
  const [cycleOv, setCycleOv] = useState<Record<EnergyType, number>>(() => {
    const o = {} as Record<EnergyType, number>;
    for (const t of ENERGY_ORDER) o[t] = Number(scenario.roundTripDays) || 1;
    return o;
  });

  // 当前能源列直接写回工作台 scenario，其余列写本地覆盖值
  const setEnergyParam = (t: EnergyType, field: 'consumption' | 'price', v: number) => {
    if (t === scenario.energy.type) {
      update(field === 'consumption' ? 'energy.consumptionPer100km' : 'energy.unitPrice', v);
    } else {
      setEnergyOv((p) => ({ ...p, [t]: { ...p[t], [field === 'consumption' ? 'consumption' : 'price']: v } }));
    }
  };
  const setVehicleParam = (t: EnergyType, field: 'purchase' | 'rent' | 'subsidy' | 'insurance', v: number) => {
    if (t === scenario.energy.type) {
      update(
        field === 'purchase'
          ? 'cost.purchasePrice'
          : field === 'rent'
            ? 'cost.monthlyRent'
            : field === 'subsidy'
              ? 'cost.subsidy'
              : 'cost.insuranceAnnual',
        v
      );
    } else {
      setVehicleOv((p) => ({
        ...p,
        [t]: {
          ...p[t],
          [field === 'purchase'
            ? 'purchasePrice'
            : field === 'rent'
              ? 'monthlyRent'
              : field === 'subsidy'
                ? 'subsidy'
                : 'insuranceAnnual']: v,
        },
      }));
    }
  };
  const setCycleParam = (t: EnergyType, v: number) => {
    if (t === scenario.energy.type) update('roundTripDays', v);
    else setCycleOv((p) => ({ ...p, [t]: v }));
  };

  const rows = useMemo(
    () =>
      compareTypes.map((t) => {
        const isCurrent = t === scenario.energy.type;
        const sc = buildCompareScenario(scenario, t, isCurrent, energyOv, vehicleOv, cycleOv);
        return { type: t, scenario: sc, result: calculate(sc), isCurrent };
      }),
    [scenario, compareTypes, energyOv, vehicleOv, cycleOv]
  );

  const best = useMemo(() => {
    if (!rows.length) return null;
    return rows.reduce((a, b) => (b.result.netProfitPerVehicle > a.result.netProfitPerVehicle ? b : a));
  }, [rows]);

  const toggleType = (t: EnergyType, checked: boolean) => {
    if (checked) setCompareTypes([...compareTypes, t].filter((v, i, arr) => arr.indexOf(v) === i));
    else if (compareTypes.length > 1) setCompareTypes(compareTypes.filter((x) => x !== t));
    else MessagePlugin.warning('至少保留一种能源');
  };

  const barOption = useMemo(
    () => ({
      grid: { left: 60, right: 20, top: 30, bottom: 40 },
      tooltip: { trigger: 'axis', confine: true, valueFormatter: (v: number) => yuan(v, 0) },
      legend: { data: ['单车月净利', '月总收入', '月总成本'], top: 0, textStyle: { color: 'var(--td-text-color-secondary)', fontSize: 12 } },
      xAxis: { type: 'category', data: rows.map((r) => energyLabel(r.type)), axisLabel: { color: 'var(--td-text-color-secondary)' } },
      yAxis: {
        type: 'value',
        axisLabel: { color: 'var(--td-text-color-secondary)', formatter: (v: number) => (v / 10000).toFixed(1) + '万' },
        splitLine: { lineStyle: { color: 'var(--td-component-stroke)' } },
      },
      series: [
        { name: '月总收入', type: 'bar', data: rows.map((r) => Math.round(r.result.totalRevenue)), itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 34 },
        { name: '月总成本', type: 'bar', data: rows.map((r) => Math.round(r.result.totalCost)), itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 34 },
        {
          name: '单车月净利',
          itemStyle: { color: '#d54941', borderRadius: [4, 4, 0, 0] },
          data: rows.map((r) => ({
            value: Math.round(r.result.netProfitPerVehicle),
            itemStyle: { color: r.result.netProfit >= 0 ? '#d54941' : '#2ba471', borderRadius: [4, 4, 0, 0] },
          })),
          barMaxWidth: 34,
        },
      ],
      media: [
        {
          query: { maxWidth: 639 },
          option: {
            grid: { left: 48, right: 14, top: 56, bottom: 28 },
            legend: { bottom: 0, top: 'auto', textStyle: { fontSize: 11 } },
          },
        },
      ],
    }),
    [rows]
  );

  const costStackOption = useMemo(() => {
    // 沿用工作台口径：分类与工作台「月度成本结构」保持一一对应，确保两处自洽
    //  - 「折旧/租金」仅取车头折旧/租金（f.depreciation），与工作台「车辆折旧/租金」同口径；
    //  - 挂车租金并入「其他固定」，使 6 类之和仍等于月总成本（无遗漏）。
    const cats = ['能源', '过路费', '折旧/租金', '驾驶员', '其他固定', '管理'];
    const pick = (r: (typeof rows)[number]) => {
      const f = r.result.fixedCost;
      return [
        Math.round(r.result.totalEnergyCost),
        Math.round(r.result.totalToll),
        Math.round(f.depreciation),
        Math.round(f.driver),
        Math.round(f.maintenance + f.tyre + f.insurance + f.misc + f.trailerRent),
        Math.round(f.management),
      ];
    };
    const colors = ['#10b981', '#f59e0b', '#3b82f6', '#8b5cf6', '#64748b', '#a3a3a3'];
    return {
      grid: { left: 60, right: 20, top: 30, bottom: 40 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, valueFormatter: (v: number) => yuan(v, 0) },
      legend: { data: cats, top: 0, textStyle: { color: 'var(--td-text-color-secondary)', fontSize: 12 } },
      xAxis: { type: 'category', data: rows.map((r) => energyLabel(r.type)), axisLabel: { color: 'var(--td-text-color-secondary)' } },
      yAxis: {
        type: 'value',
        axisLabel: { color: 'var(--td-text-color-secondary)', formatter: (v: number) => (v / 10000).toFixed(1) + '万' },
        splitLine: { lineStyle: { color: 'var(--td-component-stroke)' } },
      },
      series: cats.map((c, i) => ({
        name: c,
        type: 'bar',
        stack: 'cost',
        data: rows.map((r) => pick(r)[i]),
        itemStyle: { color: colors[i] },
        barMaxWidth: 46,
      })),
      media: [
        {
          query: { maxWidth: 639 },
          option: {
            grid: { left: 48, right: 14, top: 56, bottom: 28 },
            legend: { bottom: 0, top: 'auto', textStyle: { fontSize: 11 } },
          },
        },
      ],
    };
  }, [rows]);

  const onExport = async () => {
    try {
      await api.exportXlsx(rows.map((r) => r.scenario), `多能源对比_${scenario.projectName}.xlsx`);
      MessagePlugin.success('已导出多方案对比 Excel');
    } catch (e: any) {
      MessagePlugin.error('导出失败：' + e.message);
    }
  };

  // 当前能源标签（用于列头高亮）
  const currentType = scenario.energy.type;

  return (
    <div>
      <Card style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
              参与对比的能源类型
            </div>
            <div style={{ display: 'flex', gap: 16 }}>
              {ALL.map((t) => (
                <Checkbox key={t} checked={compareTypes.includes(t)} onChange={(c) => toggleType(t, c)}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="ls-dot" style={{ background: energyColor(t) }} />
                    {energyLabel(t)}
                  </span>
                </Checkbox>
              ))}
            </div>
          </div>
          <Button theme="primary" icon={<DownloadIcon />} onClick={onExport}>
            导出对比 Excel
          </Button>
        </div>
      </Card>

      {best && (
        <Card style={{ marginBottom: 18, borderColor: energyColor(best.type) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 22 }}>🏆</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                最优方案：<span style={{ color: energyColor(best.type) }}>{energyLabel(best.type)}</span>
                {best.isCurrent && <span className="ls-muted" style={{ fontSize: 12, marginLeft: 8 }}>(当前工作台能源)</span>}
              </div>
              <div className="ls-muted" style={{ fontSize: 13, marginTop: 2 }}>
                单车月净利 <b style={{ color: profitColor(best.result.netProfitPerVehicle) }}>{yuan(best.result.netProfitPerVehicle, 0)}</b>
                　·　净利率 {pct(best.result.netMargin * 100)}　·　运价安全边际 {pct(best.result.breakEven.priceSafetyMargin)}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* 共享基础条件（与工作台一致，固定成本同源） */}
      <Card title="对比基础条件" icon={<SlidersHorizontal size={16} />} style={{ marginBottom: 18 }}>
        <div className="ls-muted" style={{ fontSize: 12, marginBottom: 12 }}>
          以下固定成本因素在所有能源方案间完全一致，修改请到「测算工作台」。各能源的能耗、能源价、购车价/租金/补贴/保险、往返周期按列分别（见下方参数表）。
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 10 }}>
          <BaseItem label="业务模式" value={isLong ? (scenario.longHaulReturnLoaded !== false ? '长途·往返载货' : '长途·单程载货') : '短驳·单程载货'} />
          <BaseItem label="单边运距" value={`${num(scenario.oneWayDistanceKm, 0)} 公里`} />
          <BaseItem label="月作业天数" value={`${num(scenario.workDaysPerMonth, 0)} 天`} sub="月拉运趟次=月作业天数÷往返1趟周期（按能源分别）" />
          <BaseItem label="投入车辆数" value={`${scenario.vehicleCount} 辆`} />
          <BaseItem
            label="过路费"
            value={
              scenario.toll.autoCalc
                ? `费率 ${num(scenario.toll.ratePerKm, 3)} 元/km`
                : `手工 ${num(scenario.toll.manualPerTrip, 0)} 元/单程`
            }
            sub={scenario.toll.exemptionPerTrip > 0 ? `减免 ${num(scenario.toll.exemptionPerTrip, 0)} 元/单程` : '无减免'}
          />
          <BaseItem
            label="司机工资"
            value={
              scenario.cost.driverPayMode === 'perTrip'
                ? `按趟 ${num(scenario.cost.driverPayPerTrip, 0)} 元/往返趟`
                : `月薪 ${num(scenario.cost.driverMonthlySalary, 0)} 元/月`
            }
          />
          <BaseItem label="维修保养" value={`${num(scenario.cost.maintenancePer100kKm, 0)} 元/10万km`} />
          <BaseItem label="轮胎损耗" value={`${scenario.cost.tyreCount}条 × ${num(scenario.cost.tyreUnitPrice, 0)}元`} />
          <BaseItem label="管理费率" value={`${pct(scenario.cost.managementRate * 100)}`} />
          <BaseItem label="综合税率" value={`${pct(scenario.taxRate * 100)}`} />
          {isLease ? (
            <BaseItem label="车辆条件" value="整车租赁" sub={`租金见各能源参数表`} />
          ) : (
            <BaseItem label="车辆条件" value="自购折旧" sub={`折旧年限 ${scenario.cost.amortizeYears} 年（共用）`} />
          )}
        </div>
      </Card>

      {/* 各能源车型与能源参数（可编辑） */}
      <Card title="各能源车型与能源参数" icon={<Car size={16} />} style={{ marginBottom: 18 }}>
        <div className="ls-muted" style={{ fontSize: 12, marginBottom: 12 }}>
          车辆裸车价/租金/购置补贴/保险因动力类型而异，故分列展示并可独立修改（均跟随各能源车型自身取值，折旧据此自洽）；其余项修改后将实时重算下方图表与指标。
        </div>
        <div className="ls-scroll-x">
          <table className="ls-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'left', minWidth: 130 }}>参数 \ 能源</th>
                {rows.map((r) => (
                  <th key={r.type} style={{ color: energyColor(r.type), minWidth: 150 }}>
                    {energyLabel(r.type)}
                    {r.isCurrent && <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--td-text-color-placeholder)' }}>（工作台）</div>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>百公里能耗</td>
                {rows.map((r) => (
                  <td key={r.type}>
                    <NumField
                      label=""
                      value={r.isCurrent ? scenario.energy.consumptionPer100km : energyOv[r.type].consumption}
                      onChange={(v) => setEnergyParam(r.type, 'consumption', v)}
                      suffix={consumptionUnit(r.type)}
                      step={0.5}
                      decimalPlaces={1}
                      min={0}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td>能源枪口价</td>
                {rows.map((r) => (
                  <td key={r.type}>
                    <NumField
                      label=""
                      value={r.isCurrent ? scenario.energy.unitPrice : energyOv[r.type].price}
                      onChange={(v) => setEnergyParam(r.type, 'price', v)}
                      suffix={`元/${energyUnit(r.type)}`}
                      step={0.1}
                      decimalPlaces={2}
                      min={0}
                    />
                  </td>
                ))}
              </tr>
              <tr className="row-sum">
                <td>往返 1 趟周期</td>
                {rows.map((r) => (
                  <td key={r.type}>
                    <NumField
                      label=""
                      value={r.isCurrent ? scenario.roundTripDays : cycleOv[r.type]}
                      onChange={(v) => setCycleParam(r.type, v)}
                      suffix="天/趟"
                      step={0.1}
                      decimalPlaces={1}
                      min={0.1}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td>月拉运趟次</td>
                {rows.map((r) => (
                  <td key={r.type} className="ls-derived-cell">
                    {num(r.result.monthlyTrips, 1)} 趟/月
                  </td>
                ))}
              </tr>
              <tr className="row-sum">
                <td>{isLease ? '车辆月租金' : '购车价格'}</td>
                {rows.map((r) => (
                  <td key={r.type}>
                    <NumField
                      label=""
                      value={r.isCurrent ? (isLease ? scenario.cost.monthlyRent : scenario.cost.purchasePrice) : isLease ? vehicleOv[r.type].monthlyRent : vehicleOv[r.type].purchasePrice}
                      onChange={(v) => setVehicleParam(r.type, isLease ? 'rent' : 'purchase', v)}
                      suffix="元"
                      step={isLease ? 100 : 10000}
                      decimalPlaces={0}
                      min={0}
                    />
                  </td>
                ))}
              </tr>
              {!isLease && (
                <tr>
                  <td>购置补贴（单车）</td>
                  {rows.map((r) => (
                    <td key={r.type}>
                      <NumField
                        label=""
                        value={r.isCurrent ? scenario.cost.subsidy : vehicleOv[r.type].subsidy}
                        onChange={(v) => setVehicleParam(r.type, 'subsidy', v)}
                        suffix="元"
                        step={1000}
                        decimalPlaces={0}
                        min={0}
                      />
                    </td>
                  ))}
                </tr>
              )}
              <tr className="row-sum">
                <td>年保险费</td>
                {rows.map((r) => (
                  <td key={r.type}>
                    <NumField
                      label=""
                      value={r.isCurrent ? scenario.cost.insuranceAnnual : vehicleOv[r.type].insuranceAnnual}
                      onChange={(v) => setVehicleParam(r.type, 'insurance', v)}
                      suffix="元/年"
                      step={500}
                      decimalPlaces={0}
                      min={0}
                    />
                  </td>
                ))}
              </tr>
              {!isLease && (
                <tr>
                  <td>月折旧（单车）</td>
                  {rows.map((r) => (
                    <td key={r.type} className="ls-derived-cell">
                      {yuan(r.result.fixedCost.depreciation / Math.max(1, scenario.vehicleCount), 0)} /月
                    </td>
                  ))}
                </tr>
              )}
              {!isLease && (
                <tr>
                  <td>折旧年限</td>
                  {rows.map((r) => (
                    <td key={r.type} className="ls-derived-cell">
                      {scenario.cost.amortizeYears} 年（共用）
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="ls-2col" style={{ marginBottom: 18 }}>
        <Card title="盈利能力对比" icon={<BarChart3 size={16} />}>
          <ReactECharts option={barOption} style={{ height: 300 }} notMerge />
        </Card>
        <Card title="成本结构对比" icon={<PieChart size={16} />}>
          <ReactECharts option={costStackOption} style={{ height: 300 }} notMerge />
        </Card>
      </div>

      <Card title="关键指标明细" icon={<TableIcon size={16} />} noPad>
        <div className="ls-scroll-x">
          <table className="ls-table">
            <thead>
              <tr>
                <th>指标</th>
                {rows.map((r) => (
                  <th key={r.type} style={{ color: energyColor(r.type) }}>
                    {energyLabel(r.type)}
                    {r.isCurrent && <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--td-text-color-placeholder)' }}> ·工作台</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <MetricRow label="单车月净利润（元）" rows={rows} pick={(r) => r.result.netProfitPerVehicle} money highlight />
              <MetricRow label="车队月净利润（元）" rows={rows} pick={(r) => r.result.netProfit} money />
              <MetricRow label="月总收入（元）" rows={rows} pick={(r) => r.result.totalRevenue} money />
              <MetricRow label="月总成本（元）" rows={rows} pick={(r) => r.result.totalCost} money />
              <MetricRow label="月能源成本（元）" rows={rows} pick={(r) => r.result.totalEnergyCost} money />
              <MetricRow label="月过路费（元）" rows={rows} pick={(r) => r.result.totalToll} money />
              <MetricRow label="毛利率" rows={rows} pick={(r) => r.result.grossMargin * 100} suffix="%" digits={1} />
              <MetricRow label="净利率" rows={rows} pick={(r) => r.result.netMargin * 100} suffix="%" digits={1} />
              <MetricRow label="单公里成本（元）" rows={rows} pick={(r) => r.result.costPerKm} digits={2} />
              <MetricRow label="盈亏平衡运价（元/吨）" rows={rows} pick={(r) => r.result.breakEven.breakEvenUnitPrice} digits={1} />
              <MetricRow label="运价安全边际" rows={rows} pick={(r) => r.result.breakEven.priceSafetyMargin} suffix="%" digits={1} />
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function energyUnit(t: EnergyType): string {
  return ({ hydrogen: '公斤', lng: '公斤', diesel: '升', electric: '度' } as Record<EnergyType, string>)[t];
}

function consumptionUnit(t: EnergyType): string {
  return ({ hydrogen: '公斤/百公里', lng: '公斤/百公里', diesel: '升/百公里', electric: '度/百公里' } as Record<EnergyType, string>)[t];
}

function BaseItem({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ background: 'var(--td-bg-color-component, #f3f3f3)', borderRadius: 8, padding: '8px 10px' }}>
      <div style={{ fontSize: 12, color: 'var(--td-text-color-secondary)' }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--td-text-color-placeholder)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function MetricRow({
  label,
  rows,
  pick,
  money,
  suffix,
  digits = 0,
  highlight,
}: {
  label: string;
  rows: Array<{ type: EnergyType; result: any; isCurrent: boolean }>;
  pick: (r: any) => number;
  money?: boolean;
  suffix?: string;
  digits?: number;
  highlight?: boolean;
}) {
  const vals = rows.map(pick);
  const max = Math.max(...vals);
  return (
    <tr className={highlight ? 'row-sum' : ''}>
      <td>{label}</td>
      {rows.map((r, i) => {
        const v = vals[i];
        const isMax = highlight && v === max;
        const color = money || suffix === '%' ? (v >= 0 ? undefined : 'var(--profit-down)') : undefined;
        const display = money ? yuan(v, digits) : num(v, digits) + (suffix || '');
        return (
          <td key={r.type} style={{ color: isMax ? 'var(--profit-up)' : color, fontWeight: isMax ? 800 : undefined }}>
            {display}
          </td>
        );
      })}
    </tr>
  );
}
