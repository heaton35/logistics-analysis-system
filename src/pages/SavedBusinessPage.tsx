/**
 * 业务库 —— 已保存业务的管理与多业务横向对比
 * 对应需求：业务命名保存、勾选多业务对比运营优劣
 */
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactECharts from 'echarts-for-react';
import { Button, Checkbox, MessagePlugin, Dialog, Input, Tag } from 'tdesign-react';
import { DownloadIcon } from 'tdesign-icons-react';
import { Layers, BarChart3, PieChart, Table as TableIcon } from 'lucide-react';
import { useScenario } from '../store/ScenarioContext';
import { Card } from '../components/ui/Primitives';
import { calculate } from '../core/model';
import type { Scenario, CalcResult } from '../core/types';
import { energyColor, energyLabel } from '../components/ui/Primitives';
import { yuan, num, pct, profitColor } from '../utils/format';
import { modeLabel } from '../utils/modeLabel';

const PALETTE = ['#3b82f6', '#d54941', '#2ba471', '#f59e0b', '#8b5cf6', '#0891b2', '#e11d48', '#65a30d'];

export function SavedBusinessPage() {
  const navigate = useNavigate();
  const {
    savedBusinesses,
    loadBusiness,
    deleteBusiness,
    renameBusiness,
    exportBusiness,
    importBusiness,
  } = useScenario();

  const [selected, setSelected] = useState<string[]>([]);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // 计算每个业务的测算结果
  const computed = useMemo(
    () =>
      savedBusinesses.map((b) => ({ biz: b, result: calculate(b) })),
    [savedBusinesses]
  );

  // 选中用于对比的业务
  const compareRows = useMemo(
    () => computed.filter((c) => selected.includes(c.biz.id)),
    [computed, selected]
  );

  const best = useMemo(() => {
    if (!compareRows.length) return null;
    return compareRows.reduce((a, b) =>
      b.result.netProfitPerVehicle > a.result.netProfitPerVehicle ? b : a
    );
  }, [compareRows]);

  const toggleSelect = (id: string, checked: boolean) => {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  const doLoad = (id: string) => {
    loadBusiness(id);
    MessagePlugin.success('已载入到工作台，可继续编辑');
    navigate('/workbench');
  };

  const openRename = (b: Scenario) => {
    setRenameId(b.id);
    setRenameName(b.projectName);
  };
  const confirmRename = () => {
    if (renameId) {
      renameBusiness(renameId, renameName.trim() || '未命名业务');
      MessagePlugin.success('已重命名');
    }
    setRenameId(null);
  };

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await importBusiness(file);
      MessagePlugin.success('导入成功');
    } catch (err: any) {
      MessagePlugin.error('导入失败：' + (err?.message || err));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const barOption = useMemo(() => ({
    grid: { left: 70, right: 20, top: 30, bottom: 60 },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => yuan(v, 0) },
    legend: { data: ['单车月净利', '月总收入', '月总成本'], top: 0, textStyle: { color: 'var(--td-text-color-secondary)' } },
    xAxis: {
      type: 'category',
      data: compareRows.map((r) => r.biz.projectName),
      axisLabel: { color: 'var(--td-text-color-secondary)', interval: 0, rotate: compareRows.length > 3 ? 30 : 0 },
    },
    yAxis: { type: 'value', axisLabel: { color: 'var(--td-text-color-secondary)', formatter: (v: number) => (v / 10000).toFixed(1) + '万' }, splitLine: { lineStyle: { color: 'var(--td-component-stroke)' } } },
    series: [
      { name: '月总收入', type: 'bar', data: compareRows.map((r) => Math.round(r.result.totalRevenue)), itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 34 },
      { name: '月总成本', type: 'bar', data: compareRows.map((r) => Math.round(r.result.totalCost)), itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 34 },
      {
        name: '单车月净利',
        type: 'bar',
        data: compareRows.map((r) => Math.round(r.result.netProfitPerVehicle)),
        itemStyle: { color: (p: any) => (compareRows[p.dataIndex].result.netProfit >= 0 ? '#d54941' : '#2ba471'), borderRadius: [4, 4, 0, 0] },
        barMaxWidth: 34,
      },
    ],
  }), [compareRows]);

  const costStackOption = useMemo(() => {
    const cats = ['能源', '过路费', '折旧/租金', '驾驶员', '其他固定', '管理'];
    const pick = (r: { result: CalcResult }) => {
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
      xAxis: { type: 'category', data: compareRows.map((r) => r.biz.projectName), axisLabel: { color: 'var(--td-text-color-secondary)', interval: 0, rotate: compareRows.length > 3 ? 30 : 0 } },
      yAxis: { type: 'value', axisLabel: { color: 'var(--td-text-color-secondary)', formatter: (v: number) => (v / 10000).toFixed(1) + '万' }, splitLine: { lineStyle: { color: 'var(--td-component-stroke)' } } },
      series: cats.map((c, i) => ({
        name: c,
        type: 'bar',
        stack: 'cost',
        data: compareRows.map((r) => pick(r)[i]),
        itemStyle: { color: colors[i] },
        barMaxWidth: 46,
      })),
    };
  }, [compareRows]);

  return (
    <div>
      {/* 顶部操作条 */}
      <Card style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div className="ls-muted" style={{ fontSize: 13 }}>
            已保存 <b style={{ color: 'var(--td-text-color-primary)' }}>{savedBusinesses.length}</b> 项业务
            （本地浏览器存储；勾选 2 项及以上可横向对比优劣）
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button icon={<DownloadIcon />} onClick={exportBusiness} disabled={!savedBusinesses.length}>导出 JSON</Button>
            <Button onClick={() => fileRef.current?.click()}>导入 JSON</Button>
            <input ref={fileRef} type="file" accept="application/json" style={{ display: 'none' }} onChange={onImportFile} />
          </div>
        </div>
      </Card>

      {savedBusinesses.length === 0 ? (
        <Card>
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--td-text-color-placeholder)' }}>
            暂无已保存业务。请到「测算工作台」完成参数配置后，点击右上角「保存业务」命名保存。
          </div>
        </Card>
      ) : (
        <Card title="已保存业务" icon={<Layers size={16} />} noPad style={{ marginBottom: 18 }}>
          <div className="ls-scroll-x">
            <table className="ls-table">
              <thead>
                <tr>
                  <th style={{ width: 48 }}>对比</th>
                  <th>业务名称</th>
                  <th>模式</th>
                  <th>能源</th>
                  <th>单车月净利</th>
                  <th>车队月净利</th>
                  <th>净利率</th>
                  <th>更新时间</th>
                  <th style={{ width: 220 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {computed.map(({ biz, result }, i) => {
                  const up = result.netProfitPerVehicle >= 0;
                  return (
                    <tr key={biz.id}>
                      <td>
                        <Checkbox checked={selected.includes(biz.id)} onChange={(c) => toggleSelect(biz.id, c)} />
                      </td>
                      <td style={{ fontWeight: 600 }}>{biz.projectName}</td>
                      <td><Tag theme="default" variant="light" size="small">{modeLabel(biz)}</Tag></td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="ls-dot" style={{ background: energyColor(biz.energy.type) }} />
                          {energyLabel(biz.energy.type)}
                        </span>
                      </td>
                      <td style={{ color: profitColor(result.netProfitPerVehicle), fontWeight: 700 }}>{yuan(result.netProfitPerVehicle, 0)}</td>
                      <td style={{ color: profitColor(result.netProfit), fontWeight: 700 }}>{yuan(result.netProfit, 0)}</td>
                      <td>{pct(result.netMargin * 100)}</td>
                      <td className="ls-muted" style={{ fontSize: 12 }}>{(biz.updatedAt || biz.createdAt || '').slice(0, 10)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <Button size="small" theme="primary" variant="outline" onClick={() => doLoad(biz.id)}>载入</Button>
                          <Button size="small" theme="default" variant="outline" onClick={() => openRename(biz)}>重命名</Button>
                          <Button size="small" theme="danger" variant="outline" onClick={() => { deleteBusiness(biz.id); setSelected((p) => p.filter((x) => x !== biz.id)); }}>删除</Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* 多业务横向对比 */}
      {compareRows.length >= 2 && (
        <>
          {best && (
            <Card style={{ marginBottom: 18, borderColor: PALETTE[compareRows.findIndex((r) => r.biz.id === best.biz.id)] }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 22 }}>🏆</span>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    综合最优：<span style={{ color: PALETTE[compareRows.findIndex((r) => r.biz.id === best.biz.id)] }}>{best.biz.projectName}</span>
                  </div>
                  <div className="ls-muted" style={{ fontSize: 13, marginTop: 2 }}>
                    单车月净利 <b style={{ color: profitColor(best.result.netProfitPerVehicle) }}>{yuan(best.result.netProfitPerVehicle, 0)}</b>
                    　·　净利率 {pct(best.result.netMargin * 100)}
                    　·　运价安全边际 {pct(best.result.breakEven.priceSafetyMargin)}
                  </div>
                </div>
              </div>
            </Card>
          )}

          <div className="ls-2col" style={{ marginBottom: 18 }}>
            <Card title="盈利能力对比（按业务）" icon={<BarChart3 size={16} />}><ReactECharts option={barOption} style={{ height: 320 }} notMerge /></Card>
            <Card title="成本结构对比（按业务）" icon={<PieChart size={16} />}><ReactECharts option={costStackOption} style={{ height: 320 }} notMerge /></Card>
          </div>

          <Card title="关键指标横向对比" icon={<TableIcon size={16} />} noPad>
            <div className="ls-scroll-x">
              <table className="ls-table">
                <thead>
                  <tr>
                    <th>指标</th>
                    {compareRows.map((r, i) => (
                      <th key={r.biz.id} style={{ color: PALETTE[i % PALETTE.length] }}>{r.biz.projectName}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <BizRow label="业务模式" rows={compareRows} pick={(r) => modeLabel(r.biz)} text />
                  <BizRow label="能源类型" rows={compareRows} pick={(r) => energyLabel(r.biz.energy.type)} text />
                  <BizRow label="单车月净利润（元）" rows={compareRows} pick={(r) => r.result.netProfitPerVehicle} money highlight />
                  <BizRow label="车队月净利润（元）" rows={compareRows} pick={(r) => r.result.netProfit} money />
                  <BizRow label="月总收入（元）" rows={compareRows} pick={(r) => r.result.totalRevenue} money />
                  <BizRow label="月总成本（元）" rows={compareRows} pick={(r) => r.result.totalCost} money />
                  <BizRow label="月能源成本（元）" rows={compareRows} pick={(r) => r.result.totalEnergyCost} money />
                  <BizRow label="月过路费（元）" rows={compareRows} pick={(r) => r.result.totalToll} money />
                  <BizRow label="月承运总量（吨）" rows={compareRows} pick={(r) => r.result.totalMonthlyTons} digits={0} />
                  <BizRow label="毛利率" rows={compareRows} pick={(r) => r.result.grossMargin * 100} suffix="%" digits={1} />
                  <BizRow label="净利率" rows={compareRows} pick={(r) => r.result.netMargin * 100} suffix="%" digits={1} />
                  <BizRow label="单公里成本（元）" rows={compareRows} pick={(r) => r.result.costPerKm} digits={2} />
                  <BizRow label="单吨公里成本（元）" rows={compareRows} pick={(r) => r.result.costPerTonKm} digits={3} />
                  <BizRow label="盈亏平衡运价（元/吨）" rows={compareRows} pick={(r) => r.result.breakEven.breakEvenUnitPrice} digits={1} />
                  <BizRow label="运价安全边际" rows={compareRows} pick={(r) => r.result.breakEven.priceSafetyMargin} suffix="%" digits={1} />
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {compareRows.length === 1 && (
        <Card style={{ marginTop: 4 }}>
          <div className="ls-muted" style={{ fontSize: 13, textAlign: 'center' }}>已选 1 项，再勾选至少 1 项业务即可横向对比。</div>
        </Card>
      )}

      <Dialog header="重命名业务" visible={renameId !== null} onClose={() => setRenameId(null)} onConfirm={confirmRename}>
        <Input value={renameName} onChange={(v) => setRenameName(v as string)} maxlength={40} placeholder="业务名称" />
      </Dialog>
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
}: {
  label: string;
  rows: Array<{ biz: Scenario; result: CalcResult }>;
  pick: (r: { biz: Scenario; result: CalcResult }) => number | string;
  money?: boolean;
  text?: boolean;
  suffix?: string;
  digits?: number;
  highlight?: boolean;
}) {
  const raw = rows.map((r) => pick(r));
  const nums = raw.filter((v): v is number => typeof v === 'number') as number[];
  const max = nums.length ? Math.max(...nums) : null;
  const min = nums.length ? Math.min(...nums) : null;
  return (
    <tr className={highlight ? 'row-sum' : ''}>
      <td>{label}</td>
      {rows.map((r, i) => {
        const v = raw[i];
        const isMax = highlight && typeof v === 'number' && max !== null && v === max;
        const isMin = highlight && typeof v === 'number' && min !== null && v === min && v !== max;
        const color = text
          ? undefined
          : typeof v === 'number'
          ? v >= 0
            ? isMin
              ? 'var(--profit-down)'
              : undefined
            : 'var(--profit-down)'
          : undefined;
        let display: string;
        if (text) display = String(v);
        else if (typeof v === 'number') display = money ? yuan(v, digits) : num(v, digits) + (suffix || '');
        else display = String(v);
        return (
          <td key={r.biz.id} style={{ color: isMax ? 'var(--profit-up)' : color, fontWeight: isMax || isMin ? 800 : undefined }}>
            {display}
          </td>
        );
      })}
    </tr>
  );
}
