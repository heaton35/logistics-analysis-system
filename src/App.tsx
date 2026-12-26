/**
 * 物流运营分析系统 —— 应用导航外壳
 * 左栏导航 + 顶栏项目状态 + 右侧路由页面；全局由 ScenarioProvider 注入测算方案。
 * 业务库为系统首页；项目详情页聚合「测算工作台 / 路线规划 / 动态盈利模型 / 多能源对比」。
 */
import { useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Tag } from 'tdesign-react';
import {
  Home,
  SlidersHorizontal,
  Layers,
  Sparkles,
  Settings,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';

import { ScenarioProvider, useScenario } from './store/ScenarioContext';
import { AssistantProvider } from './store/AssistantContext';
import { FilterProvider } from './store/FilterContext';
import { TopFilters } from './components/TopFilters';
import { AssistantFab } from './components/AssistantFab';
import { HomePage } from './pages/HomePage';
import { BusinessDetailPage } from './pages/BusinessDetailPage';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { RoutePage } from './pages/RoutePage';
import { DynamicPage } from './pages/DynamicPage';
import { AssistantPage } from './pages/AssistantPage';
import { SettingsPage } from './pages/SettingsPage';
import { APP_CONFIG } from './config';
import { energyLabel } from './components/ui/Primitives';
import { modeLabel } from './utils/modeLabel';

interface NavItem {
  path: string;
  label: string;
  desc: string;
  icon: typeof Home;
  /** 是否为首页/分组入口（不可作为详情页内的激活态） */
  home?: boolean;
}

const NAV: NavItem[] = [
  { path: '/', label: '首页', desc: '业务库 · 项目管理', icon: Home, home: true },
  { path: '/workbench', label: '工作台', desc: '测算 · 参数录入', icon: SlidersHorizontal },
  { path: '/businesses', label: '业务库', desc: '已保存项目', icon: Layers },
  { path: '/assistant', label: 'AI 智能助手', desc: '物流专家 · 操作引导', icon: Sparkles },
  { path: '/settings', label: '系统设置', desc: '高德Key · 测算参数', icon: Settings },
];

/** 侧栏折叠状态本地存档键（仅 PC 生效；平板/手机由响应式布局接管） */
const NAV_COLLAPSE_KEY = 'ls.nav.collapsed';

/* 顶部分段标签条 —— 跟随路由切换视觉上下文 */
const SEGMENTS: { key: string; label: string; match: (p: string) => boolean }[] = [
  { key: 'home', label: '业务概览', match: (p) => p === '/' || p.startsWith('/biz') || p === '/businesses' },
  { key: 'wb', label: '测算工作台', match: (p) => p === '/workbench' || p === '/route' || p === '/dynamic' },
  { key: 'ai', label: 'AI 智能助手', match: (p) => p === '/assistant' },
  { key: 'set', label: '系统设置', match: (p) => p === '/settings' },
];

function Shell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { scenario, activeBusinessId, savedBusinesses } = useScenario();
  const activeSeg = SEGMENTS.find((s) => s.match(location.pathname))?.key || 'home';
  // 顶栏业务信息只在「确有一项已入库业务被选中」时展示：
  // 未建任何业务时，全局 scenario 仍是内置默认草稿，直接显示其名称会误导为已存在业务。
  const activeBiz = activeBusinessId ? savedBusinesses.find((b) => b.id === activeBusinessId) : undefined;
  const hasActiveBusiness = !!activeBiz;
  // 顶栏筛选条只服务业务库列表（首页 / 业务库），其它路由不渲染
  const showFilters = location.pathname === '/' || location.pathname === '/businesses';

  // 侧栏折叠（PC 端）：状态持久化，刷新后保持上次的宽窄形态
  const [navCollapsed, setNavCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NAV_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(NAV_COLLAPSE_KEY, navCollapsed ? '1' : '0');
    } catch {
      /* 隐私模式等场景忽略写入失败 */
    }
  }, [navCollapsed]);
  const toggleNav = useCallback(() => setNavCollapsed((v) => !v), []);

  return (
    <div className="ls-app">
      <div className="ls-body">
        {/* 左侧导航（PC 可折叠为纯图标窄条） */}
        <nav className={`ls-nav${navCollapsed ? ' collapsed' : ''}`}>
          <div className="ls-nav-brand">
            <div className="ls-nav-logo">
              <span style={{ fontSize: 16 }}>🚚</span>
            </div>
            <div className="ls-nav-brand-text">
              <div className="ls-nav-title">{APP_CONFIG.name}</div>
              <div className="ls-nav-sub">换氢模式测算引擎</div>
            </div>
            <button
              type="button"
              className="ls-nav-collapse"
              onClick={toggleNav}
              title={navCollapsed ? '展开侧边栏' : '收起侧边栏'}
              aria-label={navCollapsed ? '展开侧边栏' : '收起侧边栏'}
              aria-expanded={!navCollapsed}
            >
              {navCollapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            </button>
          </div>

          <div className="ls-nav-items">
            <div className="ls-nav-section">主功能</div>
            {NAV.map((it) => {
              const Icon = it.icon;
              return (
                <NavLink
                  key={it.path}
                  to={it.path}
                  end={it.home}
                  title={navCollapsed ? `${it.label} · ${it.desc}` : undefined}
                  className={({ isActive }) => `ls-nav-item${isActive ? ' active' : ''}`}
                >
                  <Icon size={17} className="ls-nav-item-icon" />
                  <div className="ls-nav-item-text">
                    <span>{it.label}</span>
                    <span className="ls-nav-item-desc">{it.desc}</span>
                  </div>
                </NavLink>
              );
            })}
          </div>

          <div className="ls-nav-foot ls-muted">
            <span className="ls-nav-foot-full">
              v{APP_CONFIG.version} · 构建 {APP_CONFIG.buildTime}
            </span>
            <span className="ls-nav-foot-mini">v{APP_CONFIG.version}</span>
          </div>
        </nav>

        {/* 主区 */}
        <div className="ls-main">
          <header className="ls-topbar">
            {/* 上行：项目状态 + 用户区 */}
            <div className="ls-topbar-main">
              {/* 未选中已入库业务时整块不渲染：避免顶栏出现与实际数据无关的文字 */}
              {hasActiveBusiness && (
                <div>
                  <h2>{scenario.projectName || '未命名项目'}</h2>
                  <div className="ls-topbar-sub">
                    {energyLabel(scenario.energy.type)} · {modeLabel(scenario)} ·{' '}
                    {scenario.vehicleCount} 车 · 月 {scenario.workDaysPerMonth} 天
                  </div>
                </div>
              )}
              <div className="ls-topbar-grow" />
              <Tag theme="success" variant="light" style={{ alignSelf: 'center' }}>
                本地引擎 · 零依赖
              </Tag>
              <div className="ls-user" title="当前用户：物流运营管理员">
                <div style={{ textAlign: 'right' }}>
                  <div className="ls-user-name">运营管理员</div>
                  <div className="ls-user-role">物流测算 · 管理员</div>
                </div>
                <div className="ls-avatar">运</div>
              </div>
            </div>
            {/* 下行：分段标签条 + 筛选条件（IPPLUS 风格） */}
            <div className="ls-topbar-subrow">
              <div className="ls-segment">
                {SEGMENTS.map((s) => (
                  <div
                    key={s.key}
                    className={`ls-segment-item${activeSeg === s.key ? ' active' : ''}`}
                    onClick={() => {
                      const nav = NAV.find((n) =>
                        s.key === 'home' ? n.path === '/' : s.key === 'wb' ? n.path === '/workbench' : s.key === 'ai' ? n.path === '/assistant' : n.path === '/settings'
                      );
                      if (nav) navigate(nav.path);
                    }}
                  >
                    {s.label}
                  </div>
                ))}
              </div>
              <div className="ls-topbar-spacer" />
              {/* 筛选条仅对业务库列表有意义，其余页面隐藏，避免出现无效控件 */}
              {showFilters && <TopFilters />}
            </div>
          </header>

          <main className="ls-content">
            <div className="ls-content-narrow">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/businesses" element={<HomePage />} />
                <Route path="/biz/:id" element={<BusinessDetailPage />} />
                <Route path="/workbench" element={<WorkbenchPage />} />
                <Route path="/route" element={<RoutePage onGoWorkbench={() => navigate('/workbench')} />} />
                <Route path="/dynamic" element={<DynamicPage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </main>

          {/* 全局 AI 悬浮助手 */}
          <AssistantFab />
        </div>

        {/* 手机端底部 Tab 导航（≤639px 显示，桌面/平板隐藏） */}
        <nav className="ls-bottomnav" aria-label="底部导航">
          {NAV.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.path}
                to={it.path}
                end={it.home}
                className={({ isActive }) => `ls-bottomnav-item${isActive ? ' active' : ''}`}
              >
                <Icon size={22} />
                <span>{it.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ScenarioProvider>
      <FilterProvider>
        <AssistantProvider>
          <Shell />
        </AssistantProvider>
      </FilterProvider>
    </ScenarioProvider>
  );
}
