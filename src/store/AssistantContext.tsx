/**
 * AI 智能助手 —— 全局共享对话上下文
 * ─────────────────────────────────────────
 * 把对话状态（messages）与问答逻辑（send/stop/reset）上提到 Provider，
 * 同时供「专属对话页」与「每页右下角悬浮球」复用同一段历史对话，
 * 避免在多个入口出现互相割裂的会话。
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useScenario } from './ScenarioContext';
import { energyLabel } from '../components/ui/Primitives';
import { calculate, switchEnergy } from '../core/model';
import { num, yuan, pct } from '../utils/format';
import { modeLabel } from '../utils/modeLabel';
import { isCloudConfigValid, callCloudStream } from '../api/llmClient';
import type { OpenAIMessage } from '../api/llmClient';

export interface ToolCall {
  id: string;
  name: string;
  input?: Record<string, unknown>;
  status: string;
  result?: string;
  isError?: boolean;
}

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCall[];
  pending?: boolean;
}

export const SUGGESTIONS = [
  '当前方案每月能赚多少？盈利点在哪？',
  '氢能车相比柴油车，每月成本能省多少？',
  '运单价（吨公里价）是怎么算出来的？',
  '路线规划后运距和过路费会怎么变？',
  '帮我看下哪个参数对利润最敏感？',
];

/* ============= AI 运行模式配置 ============= */
export type AiMode = 'local' | 'cloud' | 'backend' | 'auto';

export interface AiConfig {
  mode: AiMode;
  provider?: 'openai' | 'deepseek' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

const AI_CONFIG_KEY = 'logistics.aiConfig';

export const DEFAULT_AI_CONFIG: AiConfig = {
  mode: 'auto',
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.7,
};

function loadAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (raw) return { ...DEFAULT_AI_CONFIG, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_AI_CONFIG };
}

export function saveAiConfig(c: AiConfig) {
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(c));
  } catch {
    /* ignore */
  }
}

/** 当前生效的 AI 模式标签（用于界面展示） */
export function aiModeLabel(c: AiConfig, backendReady: boolean): string {
  if (c.mode === 'local') return '本地规则问答';
  if (c.mode === 'backend') return '本机后端 AI';
  if (c.mode === 'cloud') return isCloudConfigValid(c) ? `云端大模型 · ${c.model}` : '本地规则问答';
  // auto
  if (isCloudConfigValid(c)) return `云端大模型 · ${c.model}`;
  if (backendReady) return '本机后端 AI';
  return '本地规则问答';
}

function buildSystemPrompt(ctx: {
  projectName: string;
  energy: string;
  /** 已格式化的业务模式名，如「长途（往返载货）」 */
  mode: string;
  vehicleCount: number;
  workDaysPerMonth: number;
  oneWayDistanceKm: number;
  unitPrice: number;
  netProfit: number;
  revenue: number;
  energyCost: number;
  toll: number;
  depreciation: number;
  driver: number;
}): string {
  const e = energyLabel(ctx.energy as any);
  // ctx.mode 由调用方传入已格式化的业务模式名（见 utils/modeLabel，单一数据源）
  const m = ctx.mode;
  return `你是「物流运营分析系统」内置的物流与氢能商业分析专家，服务对象是新能源重卡（换氢模式）项目的市场与运营负责人。
你精通物流成本核算、能源（柴油/LNG/氢能/纯电）对比、路线规划、车辆折旧与盈亏平衡分析。

当前用户正在测算的项目上下文（会自动同步）：
- 项目名称：${ctx.projectName || '未命名'}
- 能源类型：${e}；业务模式：${m}
- 投入车辆：${ctx.vehicleCount} 辆；月作业 ${ctx.workDaysPerMonth} 天
- 单边运距：${num(ctx.oneWayDistanceKm, 1)} km；吨单价：${yuan(ctx.unitPrice)}/吨
- 当前测算：月营收 ${yuan(ctx.revenue)}，月能源成本 ${yuan(ctx.energyCost)}，过路费 ${yuan(ctx.toll)}，折旧 ${yuan(ctx.depreciation)}，驾驶员工资 ${yuan(ctx.driver)}，月净利润 ${yuan(ctx.netProfit)}

回答要求：
1. 用简体中文，语气专业而亲切，像一位懂行的行业顾问。
2. 优先结合上面的实时数据给出有依据的判断，必要时指出改进方向（如切换能源、提高趟次、争取过路费减免）。
3. 涉及金额用「元/万元」直观表达；涉及百分比用百分号。
4. 如果用户问操作类问题（怎么录入、导出、对比），给出本系统的具体步骤。
5. 不要编造政策条款；不确定时明确说明需以官方文件为准。`;
}

interface AssistantCtx {
  messages: ChatMsg[];
  input: string;
  busy: boolean;
  setInput: (v: string) => void;
  send: (text: string) => void;
  stop: () => void;
  reset: () => void;
  aiConfig: AiConfig;
  setAiConfig: (c: AiConfig) => void;
  aiStatus: string;
}

const Ctx = createContext<AssistantCtx | null>(null);

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const { scenario, result } = useScenario();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef<string>(crypto.randomUUID());
  const abortRef = useRef<AbortController | null>(null);
  // 本机后端 AI（/api/chat，需 npm run dev 启动且配置 CodeBuddy 凭证）可用性探测
  const backendReadyRef = useRef<boolean | null>(null);
  const [backendReady, setBackendReady] = useState(false);
  // 云端大模型配置（来自「系统设置」，持久化于浏览器 localStorage）
  const [aiConfig, setAiConfigState] = useState<AiConfig>(() => loadAiConfig());

  const setAiConfig = useCallback((c: AiConfig) => {
    saveAiConfig(c);
    setAiConfigState(c);
  }, []);

  // 探测本机后端是否可用：仅一次，拿到响应头即中止，避免静态部署下每次提问都打失败请求
  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ac.signal,
      body: JSON.stringify({
        sessionId: sessionRef.current,
        message: '__probe__',
        systemPrompt: '',
        permissionMode: 'bypassPermissions',
        model: 'claude-sonnet-4',
      }),
    })
      .then((resp) => {
        const ct = resp.headers.get('content-type') || '';
        const ok = resp.ok && ct.includes('text/event-stream');
        backendReadyRef.current = ok;
        if (!cancelled) setBackendReady(ok);
        ac.abort();
      })
      .catch(() => {
        backendReadyRef.current = false;
        if (!cancelled) setBackendReady(false);
      });
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, []);

  const aiStatus = aiModeLabel(aiConfig, backendReady);

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;

      // 云端多轮上下文：抓取「当前已有历史」（不含本次提问），供 OpenAI 格式复用
      const history: OpenAIMessage[] = messages
        .map((m) => ({ role: m.role, content: m.content }))
        .filter((m) => m.content && m.content.trim());

      const userMsg: ChatMsg = { id: crypto.randomUUID(), role: 'user', content: q };
      const botId = crypto.randomUUID();
      const botMsg: ChatMsg = { id: botId, role: 'assistant', content: '', pending: true };
      setMessages((p) => [...p, userMsg, botMsg]);
      setInput('');
      setBusy(true);

      const sp = buildSystemPrompt({
        projectName: scenario.projectName,
        energy: scenario.energy.type,
        mode: modeLabel(scenario),
        vehicleCount: scenario.vehicleCount,
        workDaysPerMonth: scenario.workDaysPerMonth ?? 0,
        oneWayDistanceKm: scenario.oneWayDistanceKm,
        unitPrice: scenario.outbound.unitPrice,
        netProfit: result.netProfit,
        revenue: result.totalRevenue,
        energyCost: result.totalEnergyCost,
        toll: result.totalToll,
        depreciation: result.fixedCost.depreciation,
        driver: result.fixedCost.driver,
      });

      const patchBot = (fn: (m: ChatMsg) => ChatMsg) =>
        setMessages((p) => p.map((m) => (m.id === botId ? fn(m) : m)));

      // 解析实际生效模式
      const valid = isCloudConfigValid(aiConfig);
      let mode: 'local' | 'backend' | 'cloud';
      let fallbackLocal: boolean;
      if (aiConfig.mode === 'local') {
        mode = 'local';
        fallbackLocal = false;
      } else if (aiConfig.mode === 'cloud') {
        mode = valid ? 'cloud' : 'local';
        fallbackLocal = !valid;
      } else if (aiConfig.mode === 'backend') {
        mode = 'backend';
        fallbackLocal = true;
      } else {
        // auto：云端优先，其次本机后端，最后本地规则
        if (valid) {
          mode = 'cloud';
          fallbackLocal = true;
        } else if (backendReadyRef.current === true) {
          mode = 'backend';
          fallbackLocal = true;
        } else {
          mode = 'local';
          fallbackLocal = false;
        }
      }

      try {
        if (mode === 'cloud') {
          const ac = new AbortController();
          abortRef.current = ac;
          await callCloudStream({
            config: aiConfig,
            messages: [{ role: 'system', content: sp }, ...history, { role: 'user', content: q }],
            signal: ac.signal,
            onText: (d) => patchBot((m) => ({ ...m, content: m.content + d })),
          });
          patchBot((m) => ({ ...m, pending: false }));
        } else if (mode === 'backend') {
          await streamBackend({
            q,
            sp,
            botId,
            sessionId: sessionRef.current,
            scenario,
            result,
            patchBot,
            abortRef,
            fallbackLocal,
          });
        } else {
          patchBot((m) => ({ ...m, content: localAnswer(q, scenario, result), pending: false }));
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          patchBot((m) => ({ ...m, pending: false }));
        } else if (fallbackLocal) {
          patchBot((m) => ({ ...m, content: localAnswer(q, scenario, result), pending: false }));
        } else {
          patchBot((m) => ({
            ...m,
            pending: false,
            content: `⚠️ 云端大模型调用失败：${err?.message || err}\n\n可在「系统设置」检查 API 配置，或切换为「本地规则问答」。`,
          }));
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, scenario, result, messages, aiConfig]
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const reset = useCallback(() => {
    sessionRef.current = crypto.randomUUID();
    setMessages([]);
  }, []);

  const value: AssistantCtx = {
    messages,
    input,
    busy,
    setInput,
    send,
    stop,
    reset,
    aiConfig,
    setAiConfig,
    aiStatus,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAssistant() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAssistant 必须在 AssistantProvider 内使用');
  return v;
}

/** 本地规则问答（云端静态部署无后端 AI 时的降级） */
export function localAnswer(q: string, scenario: any, result: any): string {
  const e = energyLabel(scenario.energy.type as any);
  const isH2 = scenario.energy.type === 'hydrogen';
  const has = (...kws: string[]) => kws.some((k) => q.includes(k));
  const y = (n: number) => yuan(n, 0);
  const pc = (n: number) => (n * 100).toFixed(1) + '%';

  if (has('赚', '利润', '净利', '盈利', '每月能', '多少钱')) {
    return `根据当前「${scenario.projectName}」测算（${e}）：\n· 月总收入 ${y(result.totalRevenue)}\n· 月总成本 ${y(result.totalCost)}\n· 月净利润 ${y(result.netProfit)}（净利率 ${pc(result.netMargin)}）\n· 单车月净利润 ${y(result.netProfitPerVehicle)}\n· 运价安全边际 ${pc(result.breakEven.priceSafetyMargin)}\n\n${result.netProfit >= 0 ? '当前方案盈利，安全边际越大越抗风险。' : '当前方案亏损，建议提升运单价/趟次，或切换更省能源。'}`;
  }
  if (has('氢能', '氢') && has('柴油', 'LNG', '对比', '省', '比')) {
    const other = scenario.energy.type === 'diesel' ? 'hydrogen' : 'diesel';
    const cmp = calculate(switchEnergy(scenario, other));
    const diff = result.netProfit - cmp.netProfit;
    return `以当前业务量切换能源对比（按月）：\n· 当前 ${e} 月净利 ${y(result.netProfit)}\n· 对比 ${energyLabel(other as any)} 月净利 ${y(cmp.netProfit)}\n· 差额 ${y(diff)}（当前${diff >= 0 ? '更优' : '更差'}）\n\n可到「多能源对比」页查看四种能源完整对比与成本结构。`;
  }
  if (has('吨公里', '运单价', '单价怎么', '怎么算', '怎么计')) {
    const isSingle =
      scenario.mode === 'shuttle' ||
      (scenario.mode === 'longHaul' && scenario.longHaulReturnLoaded === false);
    const formula = isSingle
      ? '运输平均单价 ÷（单边运距 × 2）'
      : '（去程单价 ÷ 去程距离 + 返程单价 ÷ 返程距离）÷ 2';
    return `运单价（吨公里价，${isSingle ? '单边载货·返程空驶里程计入' : '往返载货·去返分别计价'}）：${formula}。\n当前平均运单价约 ${num(result.avgPricePerTonKm, 3)} 元/吨公里。\n该指标用于横向比较不同线路的运价水平。`;
  }
  if (has('过路费', '高速', '减免', '通行费')) {
    return `六轴货车通行费按 ${num(scenario.toll.ratePerKm, 3)} 元/公里 测算${scenario.toll.autoCalc ? `，高速路比例 ${num(scenario.toll.highwayRatio ?? 50, 0)}%（即单程过路费按 单边里程 × 费率 × 高速路比例 计）` : ''}。${isH2 ? '氢能车凭 ETC 在天津/山西段全额免收、宁夏段 95 折，可在「测算工作台-过路费」设减免额。' : '该能源类型暂无通行费减免政策。'}当前单趟净过路费已计入测算。`;
  }
  if (has('敏感', '哪个参数', '影响最大', '临界')) {
    return `参数敏感性分析请到「动态盈利模型」页：可单独调节 运输单价 / 能源枪口价 / 单边运距 / 月趟次 / 单趟运量，直观看到盈利临界点。一般能源价与运单价对利润最敏感。`;
  }
  if (has('回本', '回收', '多久')) {
    const net = scenario.cost.purchasePrice - scenario.cost.subsidy;
    const months = result.netProfit > 0 ? Math.ceil((net * scenario.vehicleCount) / result.netProfit) : 0;
    return `按当前月净利润 ${y(result.netProfit)} 估算，车辆购置净投入约 ${y(net * scenario.vehicleCount)}，理论回本周期约 ${months || '—'} 个月（未计资金成本，仅供参考）。\n实际请结合运营稳定性评估。`;
  }
  return `我是本地模式下的规则助手（云端部署未连接 AI 后端）。已读取当前测算：\n· 项目：${scenario.projectName}（${e}，${modeLabel(scenario)}）\n· 月净利润 ${y(result.netProfit)}，净利率 ${pc(result.netMargin)}\n\n您可以问我：每月能赚多少、氢能 vs 柴油对比、吨公里价怎么算、过路费怎么算、哪个参数最敏感等。\n如需深度对话与智能分析，请在本机以「npm run dev」启动后端（已配置 CodeBuddy 凭证）后使用。`;
}

/**
 * 本机后端 AI（/api/chat，CodeBuddy/Claude，需 npm run dev 启动）流式对话。
 * 与云端大模型路径解耦，失败时按 fallbackLocal 降级到本地规则问答。
 */
async function streamBackend(opts: {
  q: string;
  sp: string;
  botId: string;
  sessionId: string;
  scenario: any;
  result: any;
  patchBot: (fn: (m: ChatMsg) => ChatMsg) => void;
  abortRef: React.MutableRefObject<AbortController | null>;
  fallbackLocal: boolean;
}) {
  const { q, sp, botId, sessionId, scenario, result, patchBot, abortRef, fallbackLocal } = opts;
  const ac = new AbortController();
  abortRef.current = ac;
  try {
    const resp = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ac.signal,
      body: JSON.stringify({
        sessionId,
        message: q,
        systemPrompt: sp,
        permissionMode: 'bypassPermissions',
        model: 'claude-sonnet-4',
      }),
    });
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !resp.body || !ct.includes('text/event-stream')) {
      patchBot((m) => ({ ...m, content: localAnswer(q, scenario, result), pending: false }));
      return;
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n\n');
      buf = lines.pop() || '';
      for (const block of lines) {
        const line = block.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload) continue;
        let evt: any;
        try {
          evt = JSON.parse(payload);
        } catch {
          continue;
        }
        if (evt.type === 'text') {
          patchBot((m) => ({ ...m, content: m.content + evt.content }));
        } else if (evt.type === 'tool') {
          patchBot((m) => ({
            ...m,
            toolCalls: [...(m.toolCalls || []), { id: evt.id, name: evt.name, input: evt.input, status: 'running' }],
          }));
        } else if (evt.type === 'tool_result') {
          patchBot((m) => ({
            ...m,
            toolCalls: (m.toolCalls || []).map((t) =>
              t.id === evt.toolId ? { ...t, status: evt.isError ? 'error' : 'completed', result: evt.content } : t
            ),
          }));
        } else if (evt.type === 'error') {
          patchBot((m) => ({ ...m, content: m.content || `⚠️ ${evt.message}` }));
        }
      }
    }
    patchBot((m) => ({ ...m, pending: false }));
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      patchBot((m) => ({ ...m, pending: false }));
    } else if (fallbackLocal) {
      patchBot((m) => ({ ...m, content: localAnswer(q, scenario, result), pending: false }));
    } else {
      patchBot((m) => ({
        ...m,
        pending: false,
        content: m.content || `⚠️ 连接 AI 服务失败：${err?.message || err}\n（请确认后端已配置 CodeBuddy 凭证 / 已登录 CLI）`,
      }));
    }
  }
}
