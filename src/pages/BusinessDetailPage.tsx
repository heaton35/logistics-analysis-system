/**
 * 业务详情页 —— 项目的工作台入口
 * ─────────────────────────────────────────
 * 进入即载入对应业务，并在三个子模块间切换：
 *  · 测算工作台（参数录入 + 实时利润）
 *  · 路线规划（高德货车路径 + 运距回填）
 *  · 动态盈利模型（敏感分析 + 盈亏临界）
 */
import { useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Tabs, Button, Tag, MessagePlugin } from 'tdesign-react';
import { ArrowLeftIcon, SaveIcon } from 'tdesign-icons-react';
import { SlidersHorizontal, MapPinned, TrendingUp, BarChart3 } from 'lucide-react';
import { useScenario } from '../store/ScenarioContext';
import { WorkbenchPage } from './WorkbenchPage';
import { RoutePage } from './RoutePage';
import { DynamicPage } from './DynamicPage';
import { ComparePage } from './ComparePage';
import { EnergyTag } from '../components/ui/Primitives';
import { modeLabel } from '../utils/modeLabel';

type TabKey = 'workbench' | 'route' | 'dynamic' | 'compare';
const TAB_MAP: TabKey[] = ['workbench', 'route', 'dynamic', 'compare'];

export function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    savedBusinesses,
    scenario,
    activeBusinessId,
    loadBusiness,
    saveBusiness,
  } = useScenario();

  const tabParam = params.get('tab') as TabKey | null;
  const tab: TabKey = tabParam && TAB_MAP.includes(tabParam) ? tabParam : 'workbench';

  // 进入即载入业务（与地址栏 / 业务库联动）
  useEffect(() => {
    if (!id) return;
    if (activeBusinessId !== id || scenario.id !== id) {
      loadBusiness(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, activeBusinessId]);

  const biz = savedBusinesses.find((b) => b.id === id);

  if (!biz) {
    return (
      <div className="ls-card">
        <div className="ls-empty">
          <div style={{ fontSize: 15, marginBottom: 14 }}>未找到该业务，可能已被删除</div>
          <Button theme="primary" onClick={() => navigate('/')}>
            返回业务库
          </Button>
        </div>
      </div>
    );
  }

  const setTab = (v: TabKey) => {
    const next = new URLSearchParams(params);
    next.set('tab', v);
    setParams(next, { replace: true });
  };

  const modeText = modeLabel(scenario);

  return (
    <div>
      {/* 详情页头 */}
      <div className="ls-detail-head">
        <Button variant="text" icon={<ArrowLeftIcon />} onClick={() => navigate('/')}>
          业务库
        </Button>
        <div style={{ width: 1, height: 18, background: 'var(--td-component-stroke)', margin: '0 6px' }} />
        <div className="ls-detail-title">{scenario.projectName}</div>
        <EnergyTag type={scenario.energy.type} />
        <Tag theme="default" variant="light" size="small">
          {modeText}
        </Tag>
        <Tag theme="default" variant="light" size="small">
          {scenario.vehicleCount} 车 · 月 {scenario.workDaysPerMonth} 天
        </Tag>
        <div style={{ flex: 1 }} />
        <Button
          theme="primary"
          icon={<SaveIcon />}
          onClick={() => {
            saveBusiness();
            MessagePlugin.success('已保存（更新当前业务）');
          }}
        >
          保存业务
        </Button>
      </div>

      {/* 三子模块切换 */}
      <div className="ls-card" style={{ marginTop: 14, padding: 0 }}>
        <Tabs
          value={tab}
          onChange={(v) => setTab(v as TabKey)}
          style={{ padding: '0 16px' }}
        >
          <Tabs.TabPanel value="workbench" label={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <SlidersHorizontal size={15} /> 测算工作台
            </span>
          }>
            <div className="ls-detail-tab-body">
              <WorkbenchPage />
            </div>
          </Tabs.TabPanel>
          <Tabs.TabPanel value="route" label={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <MapPinned size={15} /> 路线规划
            </span>
          }>
            <div className="ls-detail-tab-body">
              <RoutePage onGoWorkbench={() => setTab('workbench')} />
            </div>
          </Tabs.TabPanel>
          <Tabs.TabPanel value="dynamic" label={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <TrendingUp size={15} /> 动态盈利模型
            </span>
          }>
            <div className="ls-detail-tab-body">
              <DynamicPage />
            </div>
          </Tabs.TabPanel>
          <Tabs.TabPanel value="compare" label={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <BarChart3 size={15} /> 多能源对比
            </span>
          }>
            <div className="ls-detail-tab-body">
              <ComparePage />
            </div>
          </Tabs.TabPanel>
        </Tabs>
      </div>
    </div>
  );
}
