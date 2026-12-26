/**
 * 实时测算结果面板（右栏吸顶）
 */
import type { ReactNode } from 'react';
import { Progress, Tooltip } from 'tdesign-react';
import { DollarSign, Wallet, TrendingUp, Percent, PieChart, Activity, Gauge } from 'lucide-react';
import type { CalcResult, EnergyType, Scenario } from '../core/types';
import { ENERGY_META } from '../core/energy';
import { monthlyDepreciationPerVehicle } from '../core/model';
import { Card, Kpi, EnergyTag, isCoarsePointer } from './ui/Primitives';
import { yuan, num, pct, profitColor } from '../utils/format';
import { modeLabel } from '../utils/modeLabel';

export function ResultPanel({ result: r, energyType, scenario }: { result: CalcResult; energyType: EnergyType; scenario?: Scenario }) {
  const be = r.breakEven;
  const profitable = r.netProfit >= 0;
  const marginPct = Math.max(0, Math.min(100, be.priceSafetyMargin));
  const coarse = isCoarsePointer();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <ModeBanner scenario={scenario} />
      {/* 核心利润卡 */}
      <div className="ls-kpi" style={{ background: profitable
        ? 'color-mix(in srgb, var(--profit-up) 9%, var(--td-bg-color-container))'
        : 'color-mix(in srgb, var(--profit-down) 9%, var(--td-bg-color-container))' }}>
        <div className="ls-kpi-accent" style={{ background: profitColor(r.netProfit) }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span className="ls-kpi-label" style={{ margin: 0 }}>单车月净利润</span>
          <EnergyTag type={energyType} />
        </div>
        <div className="ls-kpi-value" style={{ fontSize: 34, color: profitColor(r.netProfitPerVehicle) }}>
          {yuan(r.netProfitPerVehicle, 0)}
          <span className="ls-kpi-unit">元/月·辆</span>
        </div>
        <div className="ls-kpi-hint">
          车队合计净利 <b style={{ color: profitColor(r.netProfit) }}>{yuan(r.netProfit, 0)}</b> / 月　·　净利率 {pct(r.netMargin * 100)}
        </div>
      </div>

      {/* 收入/成本/毛利 —— 悬浮显示构成明细 */}
      <div className="ls-kpi-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        <Kpi label="月总收入" value={num(r.totalRevenue, 0)} unit="元" accent="var(--td-brand-color)" icon={<DollarSign size={18} />}
          tooltip={<RevenueDetail r={r} />} />
        <Kpi label="月总成本" value={num(r.totalCost, 0)} unit="元" accent="#f59e0b" icon={<Wallet size={18} />}
          tooltip={<CostDetail r={r} energyType={energyType} />} />
        <Kpi label="月毛利润" value={num(r.grossProfit, 0)} unit="元" valueColor={profitColor(r.grossProfit)} accent={profitColor(r.grossProfit)} icon={<TrendingUp size={18} />}
          tooltip={<GrossProfitDetail r={r} />} />
        <Kpi label="毛利率" value={pct(r.grossMargin * 100)} accent="#8b5cf6" icon={<Percent size={18} />}
          tooltip={<GrossMarginDetail r={r} />} />
      </div>

      {/* 成本结构 */}
      <Card title="月度成本结构（车队）" icon={<PieChart size={16} />} noPad>
        <table className="ls-table">
          <tbody>
            <CostRow label="能源成本" value={r.totalEnergyCost} total={r.totalCost} color="var(--e-hydrogen)" tip={scenario && <CostTip kind="energy" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="过路费" value={r.totalToll} total={r.totalCost} color="#f59e0b" tip={scenario && <CostTip kind="toll" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="车辆折旧/租金" value={r.fixedCost.depreciation} total={r.totalCost} color="#3b82f6" tip={scenario && <CostTip kind="dep" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="驾驶员工资" value={r.fixedCost.driver} total={r.totalCost} color="#8b5cf6" tip={scenario && <CostTip kind="driver" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="挂车租金" value={r.fixedCost.trailerRent} total={r.totalCost} color="#06b6d4" tip={scenario && <CostTip kind="trailer" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="保养+轮胎" value={r.fixedCost.maintenance + r.fixedCost.tyre} total={r.totalCost} color="#ec4899" tip={scenario && <CostTip kind="maint" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="保险+杂费" value={r.fixedCost.insurance + r.fixedCost.misc} total={r.totalCost} color="#64748b" tip={scenario && <CostTip kind="ins" r={r} s={scenario} energyType={energyType} />} />
            <CostRow label="管理成本" value={r.fixedCost.management} total={r.totalCost} color="#a3a3a3" tip={scenario && <CostTip kind="mgmt" r={r} s={scenario} energyType={energyType} />} />
            {scenario ? (
              <Tooltip content={<CostTip kind="total" r={r} s={scenario} energyType={energyType} />} placement={coarse ? 'bottom' : 'left'} trigger={coarse ? 'click' : 'hover'}>
                <tr className="row-sum ls-cost-row-hover">
                  <td>
                    <span style={{ borderBottom: '1px dotted var(--td-component-border)' }}>月总成本</span>
                  </td>
                  <td>{yuan(r.totalCost, 0)}</td>
                  <td>100%</td>
                </tr>
              </Tooltip>
            ) : (
              <tr className="row-sum">
                <td>月总成本</td>
                <td>{yuan(r.totalCost, 0)}</td>
                <td>100%</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {/* 盈亏平衡 */}
      <Card title="盈亏平衡分析" icon={<Activity size={16} />}>
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
            <span className="ls-muted">运价安全边际</span>
            <b style={{ color: marginPct > 0 ? 'var(--profit-up)' : 'var(--profit-down)' }}>{pct(be.priceSafetyMargin)}</b>
          </div>
          <Progress percentage={marginPct} theme="plump" label={false}
            color={marginPct > 15 ? '#2ba471' : marginPct > 5 ? '#e37318' : '#d54941'} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <MiniStat label="盈亏平衡运价" value={yuan(be.breakEvenUnitPrice, 1)} unit="元/吨" tip="收入等于成本时的去程运价" />
          <MiniStat label="保本能源价" value={yuan(be.breakEvenEnergyPrice, 2)} unit={`元/${ENERGY_META[energyType].unit}`} tip="其他条件不变时，能源价涨到此值即保本" />
          <MiniStat label="平均运单价" value={r.avgPricePerTonKm.toFixed(3)} unit="元/吨公里" />
          <MiniStat label="单公里成本" value={yuan(r.costPerKm, 2)} unit="元/公里" />
        </div>
      </Card>

      {/* 运营指标 */}
      <Card title="运营指标" icon={<Gauge size={16} />}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <MiniStat label="月拉运趟次" value={num(r.monthlyTrips, 1)} unit="趟" />
          <MiniStat label="月承运总量" value={num(r.totalMonthlyTons, 0)} unit="吨" />
          <MiniStat label="月里程总量" value={num(r.totalMonthlyKm, 0)} unit="公里" />
          <MiniStat label="月能源消耗" value={num(r.totalEnergyQty, 0)} unit={ENERGY_META[energyType].unit} />
        </div>
      </Card>
    </div>
  );
}

function CostRow({ label, value, total, color, tip }: { label: string; value: number; total: number; color: string; tip?: ReactNode }) {
  const coarse = isCoarsePointer();
  const p = total > 0 ? (value / total) * 100 : 0;
  // 整行作为悬浮触发区：只要鼠标落到该行任意位置即可显示明细，而不只是标签文字
  const row = (
    <tr className={tip ? 'ls-cost-row-hover' : undefined}>
      <td>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span className="ls-dot" style={{ background: color }} />
          <span style={{ borderBottom: '1px dotted var(--td-component-border)' }}>{label}</span>
        </span>
      </td>
      <td>{yuan(value, 0)}</td>
      <td className="ls-muted">{p.toFixed(1)}%</td>
    </tr>
  );
  if (!tip) return row;
  return (
    <Tooltip content={tip} placement={coarse ? 'bottom' : 'left'} trigger={coarse ? 'click' : 'hover'}>
      {row}
    </Tooltip>
  );
}

type CostKind = 'energy' | 'toll' | 'dep' | 'driver' | 'trailer' | 'maint' | 'ins' | 'mgmt' | 'total';

/** 成本结构各项的「公式 + 代入数据」悬浮说明 */
function CostTip({ kind, r, s, energyType }: { kind: CostKind; r: CalcResult; s: Scenario; energyType: EnergyType }) {
  const c = s.cost;
  const N = (v: unknown): number => {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    return isFinite(n) ? n : 0;
  };
  const oneWay = N(s.oneWayDistanceKm);
  const vehicleCount = Math.max(0, N(s.vehicleCount));
  const trips = r.monthlyTrips;
  const isLongHaul = s.mode === 'longHaul';
  const returnLoaded = isLongHaul ? s.longHaulReturnLoaded !== false : false;
  const energyConsumption = N(s.energy.consumptionPer100km);
  const energyPrice = N(s.energy.unitPrice);
  const unit = ENERGY_META[energyType].unit;
  // 月总里程口径统一为「单边距离 × 2 × 趟次 × 车数」（往返载货与单程载货均成立）
  const totalMonthlyKm = 2 * oneWay * trips * vehicleCount;
  const monthlyEnergyQty = (totalMonthlyKm * energyConsumption) / 100;
  const tollGross = s.toll.autoCalc ? oneWay * N(s.toll.ratePerKm) * (N(s.toll.highwayRatio ?? 50) / 100) : N(s.toll.manualPerTrip);
  const tollExem = N(s.toll.exemptionPerTrip);
  const tollNet = Math.max(0, tollGross - tollExem);
  const wearKm = r.wearKm;
  const isLease = c.depreciationMode === 'rent';
  const driverPayLegs = r.driverPayLegs;
  const f = r.fixedCost;

  const box = (title: string, formula: string, lines: ReactNode, value: number) => (
    <div style={{ maxWidth: 350, fontSize: 12, lineHeight: 1.8, color: 'var(--td-text-color-primary)' }}>
      <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 13 }}>{title}</div>
      <div style={{ color: 'var(--td-text-color-secondary)' }}>
        公式：<code style={{ background: 'var(--td-bg-color-component)', padding: '1px 5px', borderRadius: 4, fontSize: 11.5 }}>{formula}</code>
      </div>
      <div style={{ marginTop: 6 }}>{lines}</div>
      <div style={{ marginTop: 6, fontWeight: 700 }}>
        ＝ {yuan(value, 0)} 元/月（车队）
      </div>
    </div>
  );
  const L = (label: string, calc: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}>
      <span style={{ color: 'var(--td-text-color-secondary)', flexShrink: 0 }}>{label}</span>
      <span style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{calc}</span>
    </div>
  );

  switch (kind) {
    case 'energy':
      return box(
        '能源成本',
        '月总里程 ÷ 100 × 百公里能耗 × 能源单价',
        <div>
          {L('月总里程', `${num(oneWay, 0)} × 2 × ${num(trips, 1)} × ${vehicleCount} = ${num(totalMonthlyKm, 0)} km`)}
          {L('月能源量', `${num(totalMonthlyKm, 0)} ÷ 100 × ${energyConsumption} = ${num(monthlyEnergyQty, 0)} ${unit}`)}
          {L('能源成本', `${num(monthlyEnergyQty, 0)} × ${energyPrice} 元/${unit}`)}
        </div>,
        r.totalEnergyCost
      );
    case 'toll':
      return box(
        '过路费',
        '（单边里程 × 费率 × 高速路比例% − 减免）× 趟次 × 车数 × 2',
        <div>
          {L('单程过路费', s.toll.autoCalc
            ? `${num(oneWay, 0)} × ${num(s.toll.ratePerKm, 3)} × ${num(s.toll.highwayRatio ?? 50, 0)}% = ${yuan(tollGross, 0)}`
            : `${num(s.toll.manualPerTrip, 0)} = ${yuan(tollGross, 0)}`)}
          {L('减免后单程', `${yuan(tollGross, 0)} − ${yuan(tollExem, 0)} = ${yuan(tollNet, 0)}`)}
          {L('月过路费', `${yuan(tollNet, 0)} × ${num(trips, 1)} × ${vehicleCount} × 2`)}
        </div>,
        r.totalToll
      );
    case 'dep':
      if (isLease) {
        return box('车辆折旧/租金', '车辆月租金 × 车数', L('月租金', `${yuan(c.monthlyRent, 0)} × ${vehicleCount}`), r.fixedCost.depreciation);
      }
      const perVeh = monthlyDepreciationPerVehicle(s);
      return box(
        '车辆折旧/租金',
        '(购置价 − 补贴) × (1 + 年化利率×年限 − 残值率) ÷ (年限 × 12) × 车数',
        <div>
          {L('单车月折旧', `${yuan(c.purchasePrice - c.subsidy, 0)} × (1 + ${c.annualRate}×${c.amortizeYears} − ${c.residualRate}) ÷ (${c.amortizeYears}×12)`)}
          {L('车队折旧', `${yuan(perVeh, 0)} × ${vehicleCount}`)}
        </div>,
        r.fixedCost.depreciation
      );
    case 'driver':
      if (c.driverPayMode === 'perTrip') {
        return box(
          '驾驶员工资',
          '每往返趟工资 × 趟次 × 计价程数倍率 × 车数',
          <div>
            {L('月趟次', `${num(trips, 1)} 趟`)}
            {L('计价程数倍率', `${driverPayLegs}（${returnLoaded ? '往返载货=2程' : '单程载货=1程'}）`)}
            {L('工资', `${yuan(c.driverPayPerTrip, 0)} × ${num(trips, 1)} × ${driverPayLegs} × ${vehicleCount}`)}
          </div>,
          r.fixedCost.driver
        );
      }
      return box(
        '驾驶员工资',
        '司机月薪 × 车数',
        L('工资', `${yuan(c.driverMonthlySalary, 0)} × ${vehicleCount}`),
        r.fixedCost.driver
      );
    case 'trailer':
      return box('挂车租金', '挂车月租金 × 车数', L('租金', `${yuan(c.trailerRent, 0)} × ${vehicleCount}`), r.fixedCost.trailerRent);
    case 'maint':
      return box(
        '保养 + 轮胎',
        '(保养费率÷10万 × 里程) + (轮胎系数 × 里程)',
        <div>
          {L('月总里程', `${num(wearKm, 0)} km`)}
          {L('保养', `${num(c.maintenancePer100kKm, 0)} ÷ 100000 × ${num(wearKm, 0)} = ${yuan(f.maintenance, 0)}`)}
          {L('轮胎', `${c.tyreCount}×${yuan(c.tyreUnitPrice, 0)}×${c.tyreFactor} ÷ ${num(c.tyreLifeKm, 0)} × ${num(wearKm, 0)} = ${yuan(f.tyre, 0)}`)}
        </div>,
        f.maintenance + f.tyre
      );
    case 'ins':
      return box(
        '保险 + 杂费',
        '(年保险费÷12 + 月杂费) × 车数',
        <div>
          {L('保险', `${yuan(c.insuranceAnnual, 0)} ÷ 12 × ${vehicleCount} = ${yuan(f.insurance, 0)}`)}
          {L('杂费', `${yuan(c.miscMonthly, 0)} × ${vehicleCount} = ${yuan(f.misc, 0)}`)}
        </div>,
        f.insurance + f.misc
      );
    case 'mgmt':
      return box(
        '管理成本',
        '月总收入 × 管理费率',
        L('管理费', `${yuan(r.totalRevenue, 0)} × ${pct(c.managementRate * 100)}`),
        r.fixedCost.management
      );
    case 'total':
      return box(
        '月总成本',
        '能源成本 + 过路费 + 固定成本合计',
        <div>
          {L('能源成本', `${yuan(r.totalEnergyCost, 0)}`)}
          {L('过路费', `${yuan(r.totalToll, 0)}`)}
          {L('固定成本合计', `${yuan(r.fixedCost.total, 0)}`)}
        </div>,
        r.totalCost
      );
  }
}

function MiniStat({ label, value, unit, tip }: { label: string; value: string; unit?: string; tip?: string }) {
  const body = (
    <div style={{ background: 'var(--td-bg-color-secondarycontainer)', borderRadius: 10, padding: '10px 12px' }}>
      <div className="ls-muted" style={{ fontSize: 11.5, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 700 }}>
        {value}{unit && <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--td-text-color-placeholder)', marginLeft: 3 }}>{unit}</span>}
      </div>
    </div>
  );
  return tip ? <Tooltip content={tip}>{body}</Tooltip> : body;
}

/* ══════════════════════════════════════════════════
   KPI 悬浮构成明细面板
   ══════════════════════════════════════════════════ */

type DetailRow =
  | { section: string }
  | { label: string; value: string; note?: string; share?: number; valueColor?: string };

function DetailPanel({
  title,
  formula,
  rows,
  foot,
  tail,
}: {
  title: string;
  formula?: ReactNode;
  rows: DetailRow[];
  foot?: { label: string; value: string; color?: string };
  tail?: ReactNode;
}) {
  return (
    <div style={{ width: 322, padding: '12px 14px', fontSize: 12, color: 'var(--td-text-color-primary)' }}>
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8 }}>{title}</div>
      {formula && (
        <div
          style={{
            background: 'var(--td-bg-color-secondarycontainer)',
            borderRadius: 8,
            padding: '7px 9px',
            fontSize: 11.5,
            lineHeight: 1.6,
            color: 'var(--td-text-color-secondary)',
            marginBottom: 10,
          }}
        >
          {formula}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {rows.map((row, i) =>
          'section' in row ? (
            <div
              key={i}
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--td-text-color-placeholder)',
                marginTop: i === 0 ? 0 : 3,
                letterSpacing: 0.2,
              }}
            >
              {row.section}
            </div>
          ) : (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12 }}>{row.label}</div>
                {row.note && (
                  <div style={{ fontSize: 10.5, color: 'var(--td-text-color-placeholder)', marginTop: 1, lineHeight: 1.45 }}>
                    {row.note}
                  </div>
                )}
              </div>
              <div style={{ flexShrink: 0, textAlign: 'right', whiteSpace: 'nowrap' }}>
                <span style={{ fontWeight: 700, fontSize: 12.5, color: row.valueColor }}>{row.value}</span>
                {row.share !== undefined && isFinite(row.share) && (
                  <span style={{ fontSize: 10.5, color: 'var(--td-text-color-placeholder)', marginLeft: 5 }}>
                    {row.share.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          )
        )}
      </div>
      {foot && (
        <div
          style={{
            marginTop: 9,
            paddingTop: 8,
            borderTop: '1px solid var(--td-component-stroke)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: 12,
          }}
        >
          <span style={{ fontWeight: 700, fontSize: 12 }}>{foot.label}</span>
          <span style={{ fontWeight: 800, fontSize: 14, color: foot.color }}>{foot.value}</span>
        </div>
      )}
      {tail && (
        <div style={{ marginTop: 8, fontSize: 10.5, lineHeight: 1.55, color: 'var(--td-text-color-placeholder)' }}>{tail}</div>
      )}
    </div>
  );
}

const legTitle = (k: 'outbound' | 'inbound') => (k === 'outbound' ? '去程' : '返程');

/** 月总收入构成 */
function RevenueDetail({ r }: { r: CalcResult }) {
  const s = r.scenario;
  const rows: DetailRow[] = r.legs.map((l) => {
    const def = l.key === 'outbound' ? s.outbound : s.inbound;
    return {
      label: `${legTitle(l.key)}运费${l.cargoName ? ` · ${l.cargoName}` : ''}`,
      value: yuan(l.monthlyRevenue, 0),
      note: `${num(def.unitPrice, 0)} 元/吨 × ${num(l.monthlyTons, 0)} 吨${l.routeName ? `（${l.routeName}）` : ''}`,
      share: r.totalRevenue > 0 ? (l.monthlyRevenue / r.totalRevenue) * 100 : undefined,
    };
  });
  if (r.loadedLegCount === 1) {
    rows.push({ label: '返程（空驶）', value: yuan(0, 0), note: '无载货，不产生运费收入' });
  }
  return (
    <DetailPanel
      title="月总收入构成"
      formula={
        <>
          <div>月总收入 = Σ（各载货程运价 × 该程月承运量）</div>
          <div style={{ marginTop: 3 }}>
            月承运量 = 单趟载重 × 月趟次 {num(r.monthlyTrips, 1)} × 车辆数 {num(s.vehicleCount, 0)}
          </div>
        </>
      }
      rows={rows}
      foot={{ label: '月总收入', value: yuan(r.totalRevenue, 0), color: 'var(--td-brand-color)' }}
      tail={`月承运总量 ${num(r.totalMonthlyTons, 0)} 吨　·　平均运单价 ${r.avgPricePerTonKm.toFixed(3)} 元/吨公里`}
    />
  );
}

/** 月总成本构成 */
function CostDetail({ r, energyType }: { r: CalcResult; energyType: EnergyType }) {
  const s = r.scenario;
  const f = r.fixedCost;
  const vc = num(s.vehicleCount, 0);
  const eUnit = ENERGY_META[energyType].unit;
  const tollNet = r.legs[0]?.tollNetPerTrip ?? 0;
  const driverLegs = r.driverPayLegs;
  const sh = (v: number) => (r.totalCost > 0 ? (v / r.totalCost) * 100 : undefined);
  const variableSum = r.totalEnergyCost + r.totalToll + f.maintenance + f.tyre;

  const rows: DetailRow[] = [
    { section: `变动成本（随里程 / 趟次变化）　小计 ${yuan(variableSum, 0)}` },
    {
      label: '能源成本',
      value: yuan(r.totalEnergyCost, 0),
      share: sh(r.totalEnergyCost),
      note: `${num(r.totalMonthlyKm, 0)} km ÷ 100 × ${num(s.energy.consumptionPer100km, 1)} ${eUnit} × ${yuan(s.energy.unitPrice, 2)}/${eUnit}`,
    },
    {
      label: '过路费',
      value: yuan(r.totalToll, 0),
      share: sh(r.totalToll),
      note: `${yuan(tollNet, 0)}/单程 × ${num(r.monthlyTrips, 1)} 趟 × 2 程 × ${vc} 辆${s.toll.exemptionPerTrip > 0 ? `（已减免 ${yuan(s.toll.exemptionPerTrip, 0)}/单程）` : ''}`,
    },
    {
      label: '车头保养',
      value: yuan(f.maintenance, 0),
      share: sh(f.maintenance),
      note: `${yuan(s.cost.maintenancePer100kKm, 0)} / 10万km × ${num(r.wearKm, 0)} km`,
    },
    {
      label: '轮胎折旧',
      value: yuan(f.tyre, 0),
      share: sh(f.tyre),
      note: `${num(s.cost.tyreCount, 0)} 条 × ${yuan(s.cost.tyreUnitPrice, 0)} × 折损系数 ${s.cost.tyreFactor} ÷ ${num(s.cost.tyreLifeKm, 0)} km × 月里程 ${num(r.wearKm, 0)} km`,
    },
    { section: `固定成本（与里程无关）　小计 ${yuan(f.depreciation + f.trailerRent + f.driver + f.insurance + f.misc + f.management, 0)}` },
    {
      label: s.cost.depreciationMode === 'rent' ? '车辆租金' : '车辆折旧',
      value: yuan(f.depreciation, 0),
      share: sh(f.depreciation),
      note:
        s.cost.depreciationMode === 'rent'
          ? `${yuan(s.cost.monthlyRent, 0)}/月·辆 × ${vc} 辆`
          : `净价 ${yuan(Math.max(0, s.cost.purchasePrice - s.cost.subsidy), 0)}（车价 − 补贴）×（1 + ${pct(s.cost.annualRate * 100)}×${s.cost.amortizeYears}年 − 残值 ${pct(s.cost.residualRate * 100)}）÷（${s.cost.amortizeYears}年×12）× ${vc} 辆`,
    },
    {
      label: '挂车租金',
      value: yuan(f.trailerRent, 0),
      share: sh(f.trailerRent),
      note: `${yuan(s.cost.trailerRent, 0)}/月·辆 × ${vc} 辆`,
    },
    {
      label: '驾驶员工资',
      value: yuan(f.driver, 0),
      share: sh(f.driver),
      note:
        s.cost.driverPayMode !== 'perTrip'
          ? `${yuan(s.cost.driverMonthlySalary, 0)}/月·辆 × ${vc} 辆`
          : driverLegs > 1
            ? `${yuan(s.cost.driverPayPerTrip, 0)}/载货单程 × ${num(r.monthlyTrips, 1)} 趟 × ${driverLegs} 程 × ${vc} 辆`
            : `${yuan(s.cost.driverPayPerTrip, 0)}/往返趟 × ${num(r.monthlyTrips, 1)} 趟 × ${vc} 辆`,
    },
    {
      label: '保险费',
      value: yuan(f.insurance, 0),
      share: sh(f.insurance),
      note: `${yuan(s.cost.insuranceAnnual, 0)}/年·辆 ÷ 12 × ${vc} 辆`,
    },
    {
      label: '维修 / 救援 / 杂费',
      value: yuan(f.misc, 0),
      share: sh(f.misc),
      note: `${yuan(s.cost.miscMonthly, 0)}/月·辆 × ${vc} 辆`,
    },
    {
      label: '管理成本',
      value: yuan(f.management, 0),
      share: sh(f.management),
      note: `月总收入 ${yuan(r.totalRevenue, 0)} × ${pct(s.cost.managementRate * 100)}`,
    },
  ];

  return (
    <DetailPanel
      title="月总成本构成（车队口径）"
      formula={<div>月总成本 = 能源成本 + 过路费 + 保养 + 轮胎 + 折旧/租金 + 挂车 + 工资 + 保险 + 杂费 + 管理成本</div>}
      rows={rows}
      foot={{ label: '月总成本', value: yuan(r.totalCost, 0), color: '#f59e0b' }}
      tail={`单公里成本 ${yuan(r.costPerKm, 2)}/km　·　单吨公里成本 ${yuan(r.costPerTonKm, 3)}/吨公里`}
    />
  );
}

/** 月毛利润构成 */
function GrossProfitDetail({ r }: { r: CalcResult }) {
  const s = r.scenario;
  const perVehicle = num(s.vehicleCount, 0) ? r.grossProfit / s.vehicleCount : NaN;
  return (
    <DetailPanel
      title="月毛利润构成"
      formula={
        <>
          <div>月毛利润 = 月总收入 − 月总成本</div>
          <div style={{ marginTop: 3, color: 'var(--td-text-color-primary)' }}>
            = {yuan(r.totalRevenue, 0)} − {yuan(r.totalCost, 0)} ={' '}
            <b style={{ color: profitColor(r.grossProfit) }}>{yuan(r.grossProfit, 0)}</b>
          </div>
        </>
      }
      rows={[
        { label: '月总收入', value: `+ ${yuan(r.totalRevenue, 0)}`, note: `${r.loadedLegCount} 个载货程运费合计`, valueColor: 'var(--td-brand-color)' },
        { label: '月总成本', value: `− ${yuan(r.totalCost, 0)}`, note: `能源 ${yuan(r.totalEnergyCost, 0)} + 过路费 ${yuan(r.totalToll, 0)} + 固定成本 ${yuan(r.fixedCost.total, 0)}`, valueColor: '#f59e0b' },
      ]}
      foot={{ label: '月毛利润（税前）', value: yuan(r.grossProfit, 0), color: profitColor(r.grossProfit) }}
      tail={
        <>
          单车毛利 {yuan(perVehicle, 0)} / 月·辆　·　毛利率 {pct(r.grossMargin * 100)}
          <br />
          扣 {pct(s.taxRate * 100)} 所得税后 → 月净利润 {yuan(r.netProfit, 0)}
          {r.grossProfit <= 0 && '（亏损不计税）'}
        </>
      }
    />
  );
}

/** 毛利率公式与构成 */
function GrossMarginDetail({ r }: { r: CalcResult }) {
  const s = r.scenario;
  return (
    <DetailPanel
      title="毛利率计算公式"
      formula={
        <>
          <div>毛利率 = 月毛利润 ÷ 月总收入 × 100%</div>
          <div style={{ marginTop: 3 }}>　　　 =（月总收入 − 月总成本）÷ 月总收入 × 100%</div>
          <div style={{ marginTop: 4, color: 'var(--td-text-color-primary)' }}>
            =（{yuan(r.totalRevenue, 0)} − {yuan(r.totalCost, 0)}）÷ {yuan(r.totalRevenue, 0)} × 100%
          </div>
          <div style={{ marginTop: 2, color: 'var(--td-text-color-primary)' }}>
            = {yuan(r.grossProfit, 0)} ÷ {yuan(r.totalRevenue, 0)} × 100% ={' '}
            <b style={{ color: profitColor(r.grossProfit) }}>{pct(r.grossMargin * 100)}</b>
          </div>
        </>
      }
      rows={[
        { label: '分子：月毛利润', value: yuan(r.grossProfit, 0), note: '月总收入 − 月总成本', valueColor: profitColor(r.grossProfit) },
        { label: '分母：月总收入', value: yuan(r.totalRevenue, 0), note: `${r.loadedLegCount} 个载货程运费合计`, valueColor: 'var(--td-brand-color)' },
        { section: '参考指标' },
        { label: '成本率', value: pct(r.totalRevenue > 0 ? (r.totalCost / r.totalRevenue) * 100 : NaN), note: '月总成本 ÷ 月总收入' },
        { label: '净利率', value: pct(r.netMargin * 100), note: `月净利润 ÷ 月总收入（已扣 ${pct(s.taxRate * 100)} 所得税）` },
      ]}
      foot={{ label: '毛利率', value: pct(r.grossMargin * 100), color: profitColor(r.grossProfit) }}
      tail="毛利率为税前口径；净利率为税后口径，二者差额即所得税影响。"
    />
  );
}

/** 业务模式标识条：让用户一眼看出当前口径，避免「切了以为没反应」 */
function ModeBanner({ scenario }: { scenario?: Scenario }) {
  if (!scenario) return null;
  const isLong = scenario.mode === 'longHaul';
  const text = modeLabel(scenario);
  let color: string;
  let note: string;
  if (isLong) {
    const ret = scenario.longHaulReturnLoaded !== false;
    if (ret) {
      color = '#2ba471';
      note = '去程、返程均载货，两程各计单程里程与运费。';
    } else {
      color = '#e37318';
      note = '仅去程载货、返程空驶。车仍要开回，故里程 / 能耗 / 过路费 / 司机工资与「往返载货」一致；但少了返程货收入，利润因此低于往返载货。';
    }
  } else {
    color = '#e37318';
    note = '去程载货、返程空驶。车必须开回，返程里程恒计入：月总里程 = 单边距离 × 2 × 月拉运趟次 × 车辆数，能耗 / 过路费 / 轮胎损耗均按此往返里程计算。';
  }
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        flexWrap: 'wrap',
        background: `color-mix(in srgb, ${color} 10%, var(--td-bg-color-container))`,
        border: `1px solid color-mix(in srgb, ${color} 35%, transparent)`,
        borderRadius: 10,
        padding: '10px 12px',
      }}
    >
      <span
        style={{
          flexShrink: 0,
          background: color,
          color: '#fff',
          fontWeight: 700,
          fontSize: 12.5,
          padding: '3px 10px',
          borderRadius: 999,
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </span>
      <span style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--td-text-color-secondary)' }}>{note}</span>
    </div>
  );
}
