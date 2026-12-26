/**
 * 多业务横向对比组件（复用于业务库首页）
 * 输入已计算的业务结果列表，渲染盈利能力 / 成本结构图表 + 关键指标表。
 */
import { useMemo } from 'react';
import ReactECharts from 'echarts-for-react';
import { Button, Tag, MessagePlugin } from 'tdesign-react';
import { DownloadIcon } from 'tdesign-icons-react';
import type { Scenario, CalcResult } from '../core/types';
import { energyColor, energyLabel } from './ui/Primitives';
import { yuan, num, pct, profitColor } from '../utils/format';
import { modeLabel } from '../utils/modeLabel';
import { exportBusinessCompareXlsx } from '../api/excelClient';

export interface BizRow {
  biz: Scenario;
  result: CalcResult;
}

const PALETTE = ['#3b82f6', '#d54941', '#2ba471', '#f59e0b', '#8b5cf6', '#0891b2', '#e11d48', '#65a30d'];

export function CompareSection({ rows }: { rows: BizRow[] }) {
  const best = useMemo(() => {
    if (!rows.length) return null;
    return rows.reduce((a, b) => (b.result.netProfitPerVehicle > a.result.netProfitPerVehicle ? b : a));
  }, [rows]);

  const onExport = async () => {
    try {
      await exportBusinessCompareXlsx(rows, `业务横向对比_${rows.length}项`);
      MessagePlugin.success('已导出横向对比 Excel');
    } catch (e: any) {
      MessagePlugin.error('导出失败：' + e.message);
    }
  };

  const barOption = useMemo(
    () => ({
      grid: { left: 70, right: 20, top: 30, bottom: 60 },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => yuan(v, 0) },
      legend: {
        data: ['单车月净利', '月总收入', '月总成本'],
        top: 0,
        textStyle: { color: 'var(--td-text-color-secondary)' },
      },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.biz.projectName),
        axisLabel: {
          color: 'var(--td-text-color-secondary)',
          interval: 0,
          rotate: rows.length > 3 ? 30 : 0,
        },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: 'var(--td-text-color-secondary)',
          formatter: (v: number) => (v / 10000).toFixed(1) + '万',
        },
        splitLine: { lineStyle: { color: 'var(--td-component-stroke)' } },
      },
      series: [
        {
          name: '月总收入',
          type: 'bar',
          data: rows.map((r) => Math.round(r.result.totalRevenue)),
          itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 34,
        },
        {
          name: '月总成本',
          type: 'bar',
          data: rows.map((r) => Math.round(r.result.totalCost)),
          itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 34,
        },
        {
          name: '单车月净利',
          type: 'bar',
          // 图例使用系列固定代表色（盈利常规为红色）；每根柱按盈亏在数据项上单独着色
          itemStyle: { color: '#d54941', borderRadius: [4, 4, 0, 0] },
          data: rows.map((r) => ({
            value: Math.round(r.result.netProfitPerVehicle),
            itemStyle: { color: r.result.netProfit >= 0 ? '#d54941' : '#2ba471', borderRadius: [4, 4, 0, 0] },
          })),
          barMaxWidth: 34,
        },
      ],
    }),
    [rows]
  );

  const costStackOption = useMemo(() => {
    const cats = ['能源', '过路费', '折旧/租金', '驾驶员', '其他固定', '管理'];
    const pick = (r: BizRow) => {
      const f = r.result.fixedCost;
      return [
        Math.round(r.result.totalEnergyCost),
        Math.round(r.result.totalToll),
        Math.round(f.depreciation + f.trailerRent),
        Math.round(f.driver),
        Math.round(f.maintenance + f.tyre + f.insurance + f.misc),
        Math.round(f.management),
      ];
    };
    const colors = ['#10b981', '#f59e0b', '#3b82f6', '#8b5cf6', '#64748b', '#a3a3a3'];
    return {
      grid: { left: 70, right: 20, top: 30, bottom: 60 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => yuan(v, 0) },
      legend: { data: cats, top: 0, textStyle: { color: 'var(--td-text-color-secondary)' } },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.biz.projectName),
        axisLabel: { color: 'var(--td-text-color-secondary)', interval: 0, rotate: rows.length > 3 ? 30 : 0 },
      },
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
    };
  }, [rows]);

  if (rows.length < 2) {
    return (
      <div className="ls-empty" style={{ padding: 40 }}>
        已选 {rows.length} 项，再勾选至少 1 项业务即可横向对比。
      </div>
    );
  }

  return (
    <div>
      {best && (
        <div className="ls-card" style={{ marginBottom: 18, borderColor: PALETTE[rows.findIndex((r) => r.biz.id === best.biz.id)] }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 22 }}>🏆</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                综合最优：
                <span style={{ color: PALETTE[rows.findIndex((r) => r.biz.id === best.biz.id)] }}>
                  {best.biz.projectName}
                </span>
              </div>
              <div className="ls-muted" style={{ fontSize: 13, marginTop: 2 }}>
                单车月净利{' '}
                <b style={{ color: profitColor(best.result.netProfitPerVehicle) }}>
                  {yuan(best.result.netProfitPerVehicle, 0)}
                </b>
                　·　净利率 {pct(best.result.netMargin * 100)}　·　运价安全边际{' '}
                {pct(best.result.breakEven.priceSafetyMargin)}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="ls-cmp-toolbar" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <Button theme="primary" variant="outline" icon={<DownloadIcon />} onClick={onExport}>
          导出对比 Excel
        </Button>
      </div>

      <div className="ls-2col" style={{ marginBottom: 18 }}>
        <div className="ls-card" style={{ padding: 0 }}>
          <div className="ls-card-pad">
            <div className="ls-card-title">
              <span className="bar" />
              盈利能力对比（按业务）
            </div>
          </div>
          <ReactECharts option={barOption} style={{ height: 320 }} notMerge />
        </div>
        <div className="ls-card" style={{ padding: 0 }}>
          <div className="ls-card-pad">
            <div className="ls-card-title">
              <span className="bar" />
              成本结构对比（按业务）
            </div>
          </div>
          <ReactECharts option={costStackOption} style={{ height: 320 }} notMerge />
        </div>
      </div>

      <div className="ls-card" style={{ padding: 0 }}>
        <div className="ls-card-pad">
          <div className="ls-card-title">
            <span className="bar" />
            关键指标横向对比
          </div>
        </div>
        <div className="ls-scroll-x">
          <table className="ls-table">
            <thead>
              <tr>
                <th>指标</th>
                {rows.map((r, i) => (
                  <th key={r.biz.id} style={{ color: PALETTE[i % PALETTE.length] }}>
                    {r.biz.projectName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <BizRow label="业务模式" rows={rows} pick={(r) => modeLabel(r.biz)} text />
              <BizRow label="能源类型" rows={rows} pick={(r) => energyLabel(r.biz.energy.type)} text />
              <BizRow label="单车月净利润（元）" rows={rows} pick={(r) => r.result.netProfitPerVehicle} money highlight dir="higher" />
              <BizRow label="车队月净利润（元）" rows={rows} pick={(r) => r.result.netProfit} money dir="higher" />
              <BizRow label="月总收入（元）" rows={rows} pick={(r) => r.result.totalRevenue} money dir="higher" />
              <BizRow label="月总成本（元）" rows={rows} pick={(r) => r.result.totalCost} money dir="lower" />
              <BizRow label="月能源成本（元）" rows={rows} pick={(r) => r.result.totalEnergyCost} money dir="lower" />
              <BizRow label="月过路费（元）" rows={rows} pick={(r) => r.result.totalToll} money dir="lower" />
              <BizRow label="月承运总量（吨）" rows={rows} pick={(r) => r.result.totalMonthlyTons} digits={0} dir="higher" />
              <BizRow label="毛利率" rows={rows} pick={(r) => r.result.grossMargin * 100} suffix="%" digits={1} dir="higher" />
              <BizRow label="净利率" rows={rows} pick={(r) => r.result.netMargin * 100} suffix="%" digits={1} dir="higher" />
              <BizRow label="单公里成本（元）" rows={rows} pick={(r) => r.result.costPerKm} digits={2} dir="lower" />
              <BizRow label="单吨公里成本（元）" rows={rows} pick={(r) => r.result.costPerTonKm} digits={3} dir="lower" />
              <BizRow label="盈亏平衡运价（元/吨）" rows={rows} pick={(r) => r.result.breakEven.breakEvenUnitPrice} digits={1} dir="lower" />
              <BizRow label="运价安全边际" rows={rows} pick={(r) => r.result.breakEven.priceSafetyMargin} suffix="%" digits={1} dir="higher" />
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function BizRow({
  label,
  rows,
  pick,
  money,
  text,
  suffix,
  digits = 0,
  highlight,
  dir = 'neutral',
}: {
  label: string;
  rows: BizRow[];
  pick: (r: BizRow) => number | string;
  money?: boolean;
  text?: boolean;
  suffix?: string;
  digits?: number;
  highlight?: boolean;
  /** 指标方向：higher=越大越好（盈利类），lower=越小越好（成本类），neutral=不标色 */
  dir?: 'higher' | 'lower' | 'neutral';
}) {
  const raw = rows.map((r) => pick(r));
  const nums = raw.filter((v): v is number => typeof v === 'number') as number[];
  const max = nums.length ? Math.max(...nums) : null;
  const min = nums.length ? Math.min(...nums) : null;
  // 先按方向确定“最优值”，再派生“最差值”
  const best = dir === 'lower' ? min : dir === 'higher' ? max : null;
  const worst = dir === 'lower' ? max : dir === 'higher' ? min : null;
  const isBest = (v: number) => best !== null && v === best;
  const isWorst = (v: number) => worst !== null && v === worst && v !== best;
  return (
    <tr className={highlight ? 'row-sum' : ''}>
      <td>{label}</td>
      {rows.map((r, i) => {
        const v = raw[i];
        let display: string;
        if (text) display = String(v);
        else if (typeof v === 'number') display = money ? yuan(v, digits) : num(v, digits) + (suffix || '');
        else display = String(v);
        // 最优值用盈利红（var(--profit-up)），最差值用亏损绿（var(--profit-down)），方向语义正确
        const color =
          typeof v === 'number' && (isBest(v) || isWorst(v))
            ? isBest(v)
              ? 'var(--profit-up)'
              : 'var(--profit-down)'
            : undefined;
        return (
          <td
            key={r.biz.id}
            style={{ color, fontWeight: isBest(v as number) || isWorst(v as number) ? 800 : undefined }}
          >
            {display}
          </td>
        );
      })}
    </tr>
  );
}
