/**
 * 动态盈利模型 —— 单变量敏感性 + 盈亏临界点可视化
 * 对应需求 8
 */
import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import { Radio, Slider } from 'tdesign-react';
import { Activity, TrendingUp, Target, LineChart } from 'lucide-react';
import { useScenario } from '../store/ScenarioContext';
import { Card, Kpi } from '../components/ui/Primitives';
import { sensitivity, type SensitivityKey } from '../core/model';
import { ENERGY_META } from '../core/energy';
import { yuan, num, profitColor } from '../utils/format';

const KEYS: Array<{ key: SensitivityKey; label: string; unit: string }> = [
  { key: 'unitPrice', label: '运输单价', unit: '元/吨' },
  { key: 'energyPrice', label: '能源枪口价', unit: '元/单位' },
  { key: 'oneWayDistance', label: '单边运距', unit: '公里' },
  { key: 'trips', label: '月拉运趟次', unit: '趟' },
  { key: 'loadTons', label: '单趟运输量', unit: '吨' },
];

export function DynamicPage() {
  const { scenario, result } = useScenario();
  const [activeKey, setActiveKey] = useState<SensitivityKey>('energyPrice');
  const [range, setRange] = useState(40);

  const baseMeta = KEYS.find((k) => k.key === activeKey)!;
  // 能源枪口价单位随能源类型变化（元/公斤、元/升、元/度）
  const meta = activeKey === 'energyPrice'
    ? { ...baseMeta, unit: `元/${ENERGY_META[scenario.energy.type].unit}` }
    : baseMeta;

  const points = useMemo(
    () => sensitivity(scenario, activeKey, 41, range / 100),
    [scenario, activeKey, range]
  );

  // 当前值 & 盈亏临界点（净利=0 的插值）
  const currentX = useMemo(() => {
    switch (activeKey) {
      case 'unitPrice': return scenario.outbound.unitPrice;
      case 'energyPrice': return scenario.energy.unitPrice;
      case 'oneWayDistance': return scenario.oneWayDistanceKm;
      case 'trips': return result.monthlyTrips;
      case 'loadTons': return scenario.outbound.loadTons;
    }
  }, [scenario, activeKey, result]);

  const breakEvenX = useMemo(() => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if ((a.netProfit >= 0) !== (b.netProfit >= 0)) {
        const t = a.netProfit / (a.netProfit - b.netProfit);
        return a.x + t * (b.x - a.x);
      }
    }
    return null;
  }, [points]);

  const option = useMemo(() => ({
    grid: { left: 70, right: 30, top: 40, bottom: 50 },
    tooltip: {
      trigger: 'axis',
      formatter: (ps: any[]) => {
        const p = ps[0];
        return `${meta.label}: ${num(p.axisValue, 1)} ${meta.unit}<br/>月净利润: ${yuan(p.data, 0)}`;
      },
    },
    xAxis: {
      type: 'category', name: `${meta.label}(${meta.unit})`, nameLocation: 'middle', nameGap: 32,
      data: points.map((p) => p.x.toFixed(1)),
      axisLabel: { color: 'var(--td-text-color-secondary)' },
      nameTextStyle: { color: 'var(--td-text-color-secondary)' },
    },
    yAxis: {
      type: 'value', name: '月净利润(元)',
      axisLabel: { color: 'var(--td-text-color-secondary)', formatter: (v: number) => (v / 10000).toFixed(1) + '万' },
      splitLine: { lineStyle: { color: 'var(--td-component-stroke)' } },
      nameTextStyle: { color: 'var(--td-text-color-secondary)' },
    },
    series: [
      {
        name: '月净利润', type: 'line', smooth: true, symbol: 'none',
        data: points.map((p) => Math.round(p.netProfit)),
        lineStyle: { width: 3, color: '#2563EB' },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(37,99,235,0.28)' },
              { offset: 1, color: 'rgba(37,99,235,0.02)' },
            ],
          },
        },
        markLine: {
          silent: true, symbol: 'none',
          data: [
            { yAxis: 0, lineStyle: { color: '#d54941', type: 'dashed' }, label: { formatter: '盈亏线', color: '#d54941' } },
            ...(breakEvenX != null ? [{
              xAxis: nearestIndex(points, breakEvenX),
              lineStyle: { color: '#e37318', type: 'dashed' },
              label: { formatter: '临界点', color: '#e37318' },
            }] : []),
          ],
        },
        markPoint: {
          symbolSize: 52,
          data: [{
            name: '当前', xAxis: nearestIndex(points, currentX!), yAxis: Math.round(result.netProfit),
            itemStyle: { color: profitColorHex(result.netProfit) },
            label: { formatter: '当前', color: '#fff', fontSize: 10 },
          }],
        },
      },
    ],
  }), [points, meta, breakEvenX, currentX, result.netProfit]);

  return (
    <div className="ls-content-narrow">
      <Card style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <div>
            <div className="ls-field-label" style={{ marginBottom: 8 }}>敏感性变量</div>
            <Radio.Group variant="default-filled" value={activeKey} onChange={(v) => setActiveKey(v as SensitivityKey)}>
              {KEYS.map((k) => <Radio.Button key={k.key} value={k.key}>{k.label}</Radio.Button>)}
            </Radio.Group>
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="ls-field-label" style={{ marginBottom: 8 }}>波动区间：±{range}%</div>
            <Slider value={range} onChange={(v) => setRange(v as number)} min={10} max={80} step={5} />
          </div>
        </div>
      </Card>

      <div className="ls-kpi-grid cols-3" style={{ marginBottom: 18 }}>
        <Kpi label={`当前${meta.label}`} value={num(currentX!, 1)} unit={meta.unit} accent="var(--td-brand-color)" icon={<Activity size={18} />} />
        <Kpi label="当前月净利润" value={yuan(result.netProfit, 0)} valueColor={profitColor(result.netProfit)} accent={profitColor(result.netProfit)} icon={<TrendingUp size={18} />} />
        <Kpi label={`盈亏临界${meta.label}`} value={breakEvenX != null ? num(breakEvenX, 1) : '区间外'} unit={breakEvenX != null ? meta.unit : ''}
          accent="#e37318" icon={<Target size={18} />} hint={breakEvenX != null ? '净利润归零时的参数值' : '当前区间内始终盈利或亏损'} />
      </div>

      <Card title={`盈利敏感曲线 —— ${meta.label}`} icon={<LineChart size={16} />}>
        <ReactECharts option={option} style={{ height: 400 }} notMerge />
        <div className="ls-muted" style={{ fontSize: 12.5, marginTop: 8, textAlign: 'center' }}>
          蓝线为月净利润随「{meta.label}」变化的曲线；红色虚线为盈亏平衡线，橙色虚线为盈亏临界点，圆点为当前测算位置。
        </div>
      </Card>
    </div>
  );
}

function nearestIndex(points: Array<{ x: number }>, x: number): string {
  let idx = 0, best = Infinity;
  points.forEach((p, i) => { const d = Math.abs(p.x - x); if (d < best) { best = d; idx = i; } });
  return points[idx].x.toFixed(1);
}
function profitColorHex(v: number) { return v >= 0 ? '#d54941' : '#2ba471'; }
