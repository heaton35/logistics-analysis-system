/**
 * 云端大模型客户端 —— OpenAI 兼容协议
 * ─────────────────────────────────────────
 * 让用户自行配置「API 地址 + API Key + 模型」，由前端直接调用，
 * 无需部署后端即可获得云端大模型智能度（除本地规则问答外的新选择）。
 *
 * 协议：POST {baseUrl}/chat/completions，body 含 stream:true，
 *       响应为 SSE（data: {...}\n\n / data: [DONE]）。
 * 兼容：OpenAI / DeepSeek / 任意 OpenAI 兼容网关（含自建 CORS 代理）。
 */
import type { AiConfig } from '../store/AssistantContext';

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** 常用 provider 预设：选择后自动填充 API 地址与默认模型 */
export const PROVIDER_PRESETS: Record<
  NonNullable<AiConfig['provider']>,
  { label: string; baseUrl: string; model: string }
> = {
  openai: { label: 'OpenAI 兼容', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  custom: { label: '自定义 / 自建代理', baseUrl: '', model: '' },
};

/** 配置是否可发起云端调用（三要素齐备） */
export function isCloudConfigValid(c: AiConfig): boolean {
  return !!c.baseUrl?.trim() && !!c.apiKey?.trim() && !!c.model?.trim();
}

/**
 * 流式调用云端大模型，逐段回调 onText。
 * 出错时抛出（由调用方决定降级到本地规则或展示错误）。
 */
export async function callCloudStream(opts: {
  config: AiConfig;
  messages: OpenAIMessage[];
  signal?: AbortSignal;
  onText: (delta: string) => void;
}): Promise<void> {
  const { config, messages, signal, onText } = opts;
  const base = config.baseUrl.trim().replace(/\/+$/, '');
  const url = `${base}/chat/completions`;
  const body = {
    model: config.model.trim(),
    messages,
    stream: true,
    temperature: typeof config.temperature === 'number' ? config.temperature : 0.7,
  };

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!resp.ok || !resp.body) {
    let detail = '';
    try {
      detail = await resp.text();
    } catch {
      /* ignore */
    }
    throw new Error(`云端返回 ${resp.status}${detail ? '：' + detail.slice(0, 200) : ''}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const blocks = buf.split('\n\n');
    buf = blocks.pop() || '';
    for (const block of blocks) {
      const line = block.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      let json: any;
      try {
        json = JSON.parse(payload);
      } catch {
        continue;
      }
      const delta = json?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta) onText(delta);
    }
  }
}

/** 测试连接：发起一次最小请求并判断是否收到内容 */
export async function testCloudConnection(
  config: AiConfig
): Promise<{ ok: boolean; text: string }> {
  if (!isCloudConfigValid(config))
    return { ok: false, text: '请先填写完整的 API 地址、API Key 与模型名称' };
  try {
    let got = '';
    await callCloudStream({
      config,
      messages: [{ role: 'user', content: '你好，请只回复「OK」两个字。' }],
      onText: (d) => {
        got += d;
      },
    });
    if (got.trim()) return { ok: true, text: `连接成功，模型返回：${got.trim().slice(0, 40)}` };
    return { ok: false, text: '连接已建立但未收到内容，请检查模型配置' };
  } catch (e: any) {
    let msg = e?.message || String(e);
    if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
      msg += '（常见原因：跨域 CORS 被拦截或地址不可达；请使用支持浏览器跨域的网关/代理地址）';
    }
    return { ok: false, text: msg };
  }
}
