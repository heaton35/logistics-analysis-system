/**
 * 业务库 —— 系统首页
 * ─────────────────────────────────────────
 * 以卡片网格展示已保存的业务；醒目「新建业务」按钮触发两步向导（支持导入业务模板）；
 * 业务列表支持按「添加时间 / 盈利能力」排序；
 * 业务管理支持「批量管理模式」：多选后批量对比或批量删除，单选业务仍可编辑 / 删除；
 * 点击卡片快速进入项目详情页（测算工作台 / 路线规划 / 动态盈利模型 / 多能源对比）。
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Input,
  Select,
  Tag,
  MessagePlugin,
  Dialog,
} from 'tdesign-react';
import {
  Plus,
  Search,
  Pencil,
  Copy,
  Trash2,
  SlidersHorizontal,
  MapPin,
  TrendingUp,
  ArrowRight,
  Layers,
  CheckSquare,
  ListChecks,
  ClipboardList,
  Boxes,
  Truck,
  Wallet,
  CircleDollarSign,
  BarChart3,
  RotateCcw,
} from 'lucide-react';
import { useScenario } from '../store/ScenarioContext';
import { useBizFilter } from '../store/FilterContext';
import { NewBusinessDialog } from '../components/NewBusinessDialog';
import { CompareSection, type BizRow } from '../components/CompareSection';
import { SwipeRow } from '../components/SwipeRow';
import { PullToRefresh } from '../components/PullToRefresh';
import { Card, EnergyTag, MiniKpi, StatusPill, Bar } from '../components/ui/Primitives';
import { calculate } from '../core/model';
import type { Scenario, EnergyType } from '../core/types';
import { yuan, num, pct, profitColor } from '../utils/format';
import { modeLabel } from '../utils/modeLabel';

const ENERGY_OPTIONS = [
  { label: '全部能源', value: 'all' },
  { label: '氢能', value: 'hydrogen' },
  { label: '天然气', value: 'lng' },
  { label: '柴油', value: 'diesel' },
  { label: '纯电', value: 'electric' },
];

const SORT_OPTIONS = [
  { label: '添加时间（新 → 旧）', value: 'time_desc' },
  { label: '添加时间（旧 → 新）', value: 'time_asc' },
  { label: '盈利能力（高 → 低）', value: 'profit_desc' },
  { label: '盈利能力（低 → 高）', value: 'profit_asc' },
];

export function HomePage() {
  const navigate = useNavigate();
  const {
    savedBusinesses,
    createBusiness,
    updateBusiness,
    duplicateBusiness,
    deleteBusiness,
    loadBusiness,
  } = useScenario();

  // 筛选状态来自全局，与顶栏筛选条共享（改任一处，两处同步）
  const { filter, setFilter, reset: resetFilter, activeCount } = useBizFilter();
  const { keyword: search, energy: energyFilter, sortBy } = filter;

  const [newOpen, setNewOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [delId, setDelId] = useState<string | null>(null);
  // 批量管理
  const [manageMode, setManageMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchDelOpen, setBatchDelOpen] = useState(false);

  // 计算每个业务的测算结果
  const computed = useMemo<BizRow[]>(
    () => savedBusinesses.map((b) => ({ biz: b, result: calculate(b) })),
    [savedBusinesses]
  );

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    const { mode, profit, vehicleMin, vehicleMax } = filter;
    return computed.filter(({ biz, result }) => {
      if (energyFilter !== 'all' && biz.energy.type !== (energyFilter as EnergyType)) return false;
      if (mode !== 'all' && biz.mode !== mode) return false;
      if (profit === 'profit' && result.netProfit < 0) return false;
      if (profit === 'loss' && result.netProfit >= 0) return false;
      if (vehicleMin !== null && biz.vehicleCount < vehicleMin) return false;
      if (vehicleMax !== null && biz.vehicleCount > vehicleMax) return false;
      if (kw) {
        // 关键词覆盖：项目名 / 起讫点 / 去返程线路名与货物名
        const hay = [
          biz.projectName,
          biz.origin,
          biz.destination,
          biz.outbound?.routeName,
          biz.outbound?.cargoName,
          biz.inbound?.routeName,
          biz.inbound?.cargoName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [computed, search, energyFilter, filter]);

  // 按排序规则处理
  const sorted = useMemo(() => {
    const arr = [...filtered];
    const time = (b: Scenario) => new Date(b.createdAt || 0).getTime();
    arr.sort((a, b) => {
      switch (sortBy) {
        case 'time_asc':
          return time(a.biz) - time(b.biz);
        case 'profit_desc':
          return b.result.netProfitPerVehicle - a.result.netProfitPerVehicle;
        case 'profit_asc':
          return a.result.netProfitPerVehicle - b.result.netProfitPerVehicle;
        case 'time_desc':
        default:
          return time(b.biz) - time(a.biz);
      }
    });
    return arr;
  }, [filtered, sortBy]);

  const stats = useMemo(() => {
    const total = computed.length;
    const profitable = computed.filter((c) => c.result.netProfit >= 0).length;
    const loss = computed.filter((c) => c.result.netProfit < 0).length;
    const totalVehicles = computed.reduce((s, c) => s + c.biz.vehicleCount, 0);
    const totalNetProfit = computed.reduce((s, c) => s + c.result.netProfit, 0);
    const totalRevenue = computed.reduce((s, c) => s + c.result.totalRevenue, 0);
    const avgMargin = total
      ? (computed.reduce((s, c) => s + c.result.netMargin, 0) / total) * 100
      : 0;
    // 能源分布
    const energyDist: Record<EnergyType, number> = { hydrogen: 0, lng: 0, diesel: 0, electric: 0 };
    computed.forEach((c) => { energyDist[c.biz.energy.type]++; });
    return { total, profitable, loss, totalVehicles, totalNetProfit, totalRevenue, avgMargin, energyDist };
  }, [computed]);

  const compareRows = useMemo(
    () => computed.filter((c) => compareIds.includes(c.biz.id)),
    [computed, compareIds]
  );

  const selectedRows = useMemo(
    () => computed.filter((c) => selectedIds.includes(c.biz.id)),
    [computed, selectedIds]
  );

  const editingBiz = editId ? savedBusinesses.find((b) => b.id === editId) || null : null;

  const openNew = () => {
    setEditId(null);
    setNewOpen(true);
  };
  const openEdit = (b: Scenario) => {
    setEditId(b.id);
    setNewOpen(true);
  };
  const handleSubmit = (s: Scenario) => {
    if (editId) {
      updateBusiness(editId, s);
      MessagePlugin.success('业务信息已更新');
    } else {
      const id = createBusiness(s);
      setNewOpen(false);
      MessagePlugin.success('已创建业务，进入测算工作台查看初步结果');
      navigate(`/biz/${id}?tab=workbench`);
      return;
    }
    setNewOpen(false);
  };

  const gotoDetail = (id: string, tab: 'workbench' | 'route' | 'dynamic' | 'compare' = 'workbench') => {
    loadBusiness(id);
    navigate(`/biz/${id}?tab=${tab}`);
  };

  const confirmDelete = () => {
    if (delId) {
      deleteBusiness(delId);
      setCompareIds((p) => p.filter((x) => x !== delId));
      MessagePlugin.success('已删除业务');
    }
    setDelId(null);
  };

  // 批量管理
  const toggleManage = () => {
    setManageMode((m) => {
      if (m) setSelectedIds([]); // 退出时清空选择
      return !m;
    });
  };
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const compareSelected = () => {
    setCompareIds([...selectedIds]);
    setTimeout(() => {
      document.getElementById('ls-compare-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
    MessagePlugin.info(`已选 ${selectedIds.length} 项业务，下方已生成横向对比`);
  };
  const confirmBatchDelete = () => {
    const n = selectedIds.length;
    selectedIds.forEach((id) => deleteBusiness(id));
    setCompareIds((p) => p.filter((x) => !selectedIds.includes(x)));
    setSelectedIds([]);
    setBatchDelOpen(false);
    MessagePlugin.success(`已批量删除 ${n} 项业务`);
  };

  const renderCard = ({ biz, result }: BizRow) => {
    const up = result.netProfitPerVehicle >= 0;
    const selected = selectedIds.includes(biz.id);
    const profitStatus = result.netProfit >= 0 ? 'success' : 'error';
    const profitLabel = result.netProfit >= 0 ? '盈利中' : '亏损中';
  const card = (
    <div
      key={biz.id}
      className={`ls-biz-card${manageMode ? ' manage' : ''}${selected ? ' selected' : ''}`}
      onClick={manageMode ? () => toggleSelect(biz.id) : undefined}
      style={manageMode ? { cursor: 'pointer' } : undefined}
    >
        {manageMode && (
          <div className={`ls-biz-check${selected ? ' on' : ''}`}>
            <CheckSquare size={18} />
          </div>
        )}

        <div className="ls-biz-card-head">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
            <div className="ls-biz-name" title={biz.projectName}>
              {biz.projectName}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <StatusPill status={profitStatus}>{profitLabel}</StatusPill>
              <EnergyTag type={biz.energy.type} />
            </div>
          </div>
        </div>

        <div className="ls-biz-tags">
          <Tag theme="default" variant="light" size="small">
            {modeLabel(biz)}
          </Tag>
        </div>
        {biz.origin && biz.destination && (
          <div className="ls-biz-route">
            <MapPin size={12} /> {biz.origin} → {biz.destination} · {num(biz.oneWayDistanceKm, 0)}km
          </div>
        )}

        <div className="ls-biz-metrics">
          <div className="ls-biz-metric">
            <div className="ls-biz-metric-label">单车月净利</div>
            <div className="ls-biz-metric-val" style={{ color: profitColor(result.netProfitPerVehicle) }}>
              {yuan(result.netProfitPerVehicle, 0)}
            </div>
          </div>
          <div className="ls-biz-metric">
            <div className="ls-biz-metric-label">净利率</div>
            <div className="ls-biz-metric-val">{pct(result.netMargin * 100)}</div>
          </div>
          <div className="ls-biz-metric">
            <div className="ls-biz-metric-label">车队月净利</div>
            <div className="ls-biz-metric-val" style={{ color: profitColor(result.netProfit) }}>
              {yuan(result.netProfit, 0)}
            </div>
          </div>
        </div>

        {/* 批量模式下仅做选择；非批量模式显示快捷入口与操作 */}
        {!manageMode && (
          <>
            <div className="ls-biz-chips">
              <span className="ls-biz-chip" onClick={() => gotoDetail(biz.id, 'workbench')}>
                <SlidersHorizontal size={13} /><span className="ls-biz-chip-text">测算</span>
              </span>
              <span className="ls-biz-chip" onClick={() => gotoDetail(biz.id, 'route')}>
                <MapPin size={13} /><span className="ls-biz-chip-text">路线</span>
              </span>
              <span className="ls-biz-chip" onClick={() => gotoDetail(biz.id, 'dynamic')}>
                <TrendingUp size={13} /><span className="ls-biz-chip-text">动态</span>
              </span>
            </div>

            <div className="ls-biz-actions" style={{ justifyContent: 'space-between' }}>
              <Button
                theme="primary"
                size="small"
                onClick={() => gotoDetail(biz.id)}
                style={{ flex: 1 }}
              >
                进入项目 <ArrowRight size={14} />
              </Button>
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="ls-tx-btn" onClick={() => openEdit(biz)}>
                  <Pencil size={12} style={{ verticalAlign: '-1px', marginRight: 2 }} /><span className="ls-tx-text">编辑</span>
                </button>
                <button className="ls-tx-btn neutral" onClick={() => duplicateBusiness(biz.id)}>
                  <Copy size={12} style={{ verticalAlign: '-1px', marginRight: 2 }} /><span className="ls-tx-text">复制</span>
                </button>
                <button className="ls-tx-btn danger" onClick={() => setDelId(biz.id)}>
                  <Trash2 size={12} style={{ verticalAlign: '-1px', marginRight: 2 }} /><span className="ls-tx-text">删除</span>
                </button>
              </div>
            </div>
          </>
        )}

        {manageMode && (
          <div className="ls-biz-select-hint">
            {selected ? '✓ 已选入批量操作' : '点击卡片以选择'}
          </div>
        )}
      </div>
    );
    // 批量管理模式：直接点选，不启用左滑手势
    if (manageMode) return card;
    // 普通模式：左滑卡片即可「编辑 / 删除」，符合移动端手势习惯
    return (
      <SwipeRow
        key={biz.id}
        actions={[
          { key: 'edit', label: '编辑', icon: <Pencil size={18} />, onClick: () => openEdit(biz) },
          { key: 'del', label: '删除', icon: <Trash2 size={18} />, danger: true, onClick: () => setDelId(biz.id) },
        ]}
      >
        {card}
      </SwipeRow>
    );
  };

  // 下拉刷新：本地数据实时同步，这里给出刷新反馈（移动端手势）
  const handleRefresh = async () => {
    await new Promise((r) => setTimeout(r, 450));
    MessagePlugin.success('已刷新业务列表');
  };

  // IPPLUS 风格的概览大盘
  const renderOverview = () => {
    if (savedBusinesses.length === 0) return null;
    const energyTotal = stats.energyDist.hydrogen + stats.energyDist.lng + stats.energyDist.diesel + stats.energyDist.electric;
    return (
      <div className="ls-overview">
        <MiniKpi
          icon={<Boxes size={20} />}
          accent="var(--td-brand-color)"
          label="项目总数"
          value={stats.total}
          unit="项"
          trend={{ dir: 'flat', text: '已保存' }}
        />
        <MiniKpi
          icon={<Truck size={20} />}
          accent="#3b82f6"
          label="运营车辆"
          value={stats.totalVehicles}
          unit="辆"
          trend={{ dir: 'flat', text: '总规模' }}
        />
        <MiniKpi
          icon={<CircleDollarSign size={20} />}
          accent="var(--profit-up)"
          valueColor={profitColor(stats.totalNetProfit)}
          label="车队月净利合计"
          value={yuan(stats.totalNetProfit, 0)}
          trend={{
            dir: stats.totalNetProfit >= 0 ? 'up' : 'down',
            text: `净利率 ${pct(stats.avgMargin)}`,
          }}
        />
        <MiniKpi
          icon={<Wallet size={20} />}
          accent="#f59e0b"
          label="月收入合计"
          value={yuan(stats.totalRevenue, 0)}
          trend={{ dir: 'flat', text: '全项目' }}
        />
        <div className="ls-overview-summary">
          <div className="ls-overview-summary-head">
            <div className="ls-overview-summary-title">业务状态分布</div>
            <div className="ls-overview-summary-pills">
              <StatusPill status="success">盈利 {stats.profitable}</StatusPill>
              <StatusPill status={stats.loss > 0 ? 'error' : 'neutral'}>亏损 {stats.loss}</StatusPill>
            </div>
          </div>
          <div className="ls-overview-summary-body">
            {(['hydrogen', 'lng', 'diesel', 'electric'] as EnergyType[]).map((e) => {
              const c = stats.energyDist[e];
              const p = energyTotal > 0 ? (c / energyTotal) * 100 : 0;
              return (
                <div key={e} className="ls-edist-item">
                  <EnergyTag type={e} />
                  <span className="ls-edist-num num">{c}</span>
                  <div className="ls-edist-bar">
                    <Bar value={p} color={e === 'hydrogen' ? 'var(--e-hydrogen)' : e === 'lng' ? 'var(--e-lng)' : e === 'diesel' ? 'var(--e-diesel)' : 'var(--e-electric)'} />
                  </div>
                  <span className="ls-edist-pct ls-muted">{pct(p, 0)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <PullToRefresh onRefresh={handleRefresh}>
    <div>
      {/* IPPLUS 风格概览大盘 */}
      {renderOverview()}

      {/* Hero / 操作条 */}
      <div className="ls-home-hero">
        <div className="ls-home-hero-left">
          <div className="ls-home-title">
            <Layers size={20} style={{ color: 'var(--td-brand-color)' }} />
            业务库
          </div>
          <div className="ls-muted" style={{ fontSize: 12.5, marginTop: 4 }}>
            共 {stats.total} 项业务 · 盈利 {stats.profitable} 项 · 亏损 {stats.loss} 项 · 平均净利率 {pct(stats.avgMargin)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button
            theme="default"
            variant="outline"
            size="large"
            icon={<ClipboardList size={18} />}
            onClick={openNew}
          >
            导入模板
          </Button>
          <Button
            theme="primary"
            size="large"
            icon={<Plus size={18} />}
            onClick={openNew}
            className="ls-new-btn"
          >
            新建业务
          </Button>
        </div>
      </div>

      {/* 搜索 + 筛选 + 排序 + 批量管理 */}
      <div className="ls-home-toolbar">
        <div style={{ display: 'flex', gap: 10, flex: 1, flexWrap: 'wrap' }}>
          <Input
            value={search}
            onChange={(v) => setFilter({ keyword: v as string })}
            placeholder="搜索业务名称…"
            prefixIcon={<Search size={16} />}
            style={{ width: 240 }}
            clearable
          />
          <Select
            value={energyFilter}
            onChange={(v) => setFilter({ energy: v as string })}
            options={ENERGY_OPTIONS}
            style={{ width: 140 }}
          />
          <Select
            value={sortBy}
            onChange={(v) => setFilter({ sortBy: v as string })}
            options={SORT_OPTIONS}
            style={{ width: 190 }}
          />
          {activeCount > 0 && (
            <Button variant="text" icon={<RotateCcw size={15} />} onClick={resetFilter}>
              清除筛选（{activeCount}）
            </Button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="ls-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            已显示 {sorted.length} / {savedBusinesses.length} 项
          </div>
          <Button
            theme={manageMode ? 'primary' : 'default'}
            variant={manageMode ? 'base' : 'outline'}
            icon={<ListChecks size={16} />}
            onClick={toggleManage}
          >
            {manageMode ? '退出批量管理' : '批量管理'}
          </Button>
        </div>
      </div>

      {/* 批量操作栏 */}
      {manageMode && (
        <div className="ls-batch-bar">
          <span className="ls-batch-count">已选 {selectedIds.length} 项</span>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button
              theme="primary"
              disabled={selectedIds.length === 0}
              onClick={compareSelected}
            >
              对比所选
            </Button>
            <Button
              theme="danger"
              disabled={selectedIds.length === 0}
              onClick={() => setBatchDelOpen(true)}
            >
              删除所选
            </Button>
            <Button
              theme="default"
              variant="text"
              disabled={selectedIds.length === 0}
              onClick={() => setSelectedIds([])}
            >
              取消选择
            </Button>
          </div>
        </div>
      )}

      {/* 业务卡片网格 */}
      {sorted.length === 0 ? (
        <Card>
          <div className="ls-empty">
            {savedBusinesses.length === 0 ? (
              <>
                <div style={{ fontSize: 16, marginBottom: 10 }}>📦 还没有任何业务</div>
                <div className="ls-muted" style={{ marginBottom: 18 }}>
                  点击下方按钮，两步即可新建一项物流测算业务并自动生成初步结果；或从内置示例业务模板一键导入
                </div>
                <Button theme="primary" size="large" icon={<Plus size={18} />} onClick={openNew}>
                  新建业务
                </Button>
              </>
            ) : (
              <>
                <div className="ls-muted" style={{ marginBottom: 14 }}>
                  当前 {activeCount} 项筛选条件下没有匹配的业务，试试放宽条件。
                </div>
                <Button variant="outline" icon={<RotateCcw size={16} />} onClick={resetFilter}>
                  清除全部筛选
                </Button>
              </>
            )}
          </div>
        </Card>
      ) : (
        <div className="ls-biz-grid">{sorted.map(renderCard)}</div>
      )}

      {/* 多业务对比（锚点） */}
      <div id="ls-compare-anchor" />
      <Card title="盈利对比分析（勾选 2 项及以上业务横向对比）" icon={<BarChart3 size={16} />} style={{ marginTop: 24 }}>
        <div className="ls-muted" style={{ fontSize: 12, marginBottom: 10 }}>
          两种选择方式：① 上方「批量管理」勾选业务后点「对比所选」会自动同步到这里；② 直接在下方下拉框多选。两种方式共享同一对比结果，避免重复操作。
        </div>
        <Select
          multiple
          value={compareIds}
          onChange={(v) => setCompareIds(v as string[])}
          options={computed.map((c) => ({ label: c.biz.projectName, value: c.biz.id }))}
          placeholder="选择要对比的业务"
          style={{ width: '100%', maxWidth: 520, marginBottom: 16 }}
          filterable
          clearable
        />
        <CompareSection rows={compareRows} />
      </Card>

      {/* 新建 / 编辑业务向导（含导入模板） */}
      <NewBusinessDialog
        visible={newOpen}
        mode={editId ? 'edit' : 'create'}
        initial={editingBiz}
        onClose={() => setNewOpen(false)}
        onSubmit={handleSubmit}
      />

      {/* 删除确认 */}
      <Dialog header="删除业务" visible={delId !== null} onClose={() => setDelId(null)} onConfirm={confirmDelete}>
        确定要删除「{savedBusinesses.find((b) => b.id === delId)?.projectName}」吗？此操作不可撤销。
      </Dialog>

      {/* 批量删除确认 */}
      <Dialog
        header="批量删除业务"
        visible={batchDelOpen}
        onClose={() => setBatchDelOpen(false)}
        onConfirm={confirmBatchDelete}
      >
        确定要删除选中的 {selectedIds.length} 项业务吗？此操作不可撤销。
      </Dialog>
    </div>
    </PullToRefresh>
  );
}
