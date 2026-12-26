/**
 * 校验云端大模型客户端：
 *  - isCloudConfigValid 三要素校验
 *  - callCloudStream 对 OpenAI SSE 的解析（data: {...} / data: [DONE]）
 *  - testCloudConnection 成功 / 失败（含 CORS）分支
 * 通过全局 mock fetch，不发起真实网络请求。
 */
import { isCloudConfigValid, callCloudStream, testCloudConnection } from '../src/api/llmClient';
import type { AiConfig } from '../src/store/AssistantContext';

let pass = 0;
let fail = 0;
function assert(cond: boolean, msg: string) {
  if (cond) {
    pass++;
    console.log('  ✓', msg);
  } else {
    fail++;
    console.error('  ✗', msg);
  }
}

function makeStream(chunks: string[]) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    async read() {
      if (i < chunks.length) return { value: enc.encode(chunks[i++]), done: false };
      return { value: undefined, done: true };
    },
    getReader() {
      return this;
    },
  } as unknown as ReadableStream<Uint8Array>;
}

function makeResponse(body: ReadableStream<Uint8Array>, ok = true, status = 200) {
  return {
    ok,
    status,
    body,
  } as unknown as Response;
}

const cfg: AiConfig = {
  mode: 'cloud',
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: 'sk-test',
  model: 'gpt-4o-mini',
  temperature: 0.7,
};

(async () => {
  console.log('— isCloudConfigValid —');
  assert(isCloudConfigValid(cfg), '完整配置 => 有效');
  assert(!isCloudConfigValid({ ...cfg, apiKey: '' }), '缺 API Key => 无效');
  assert(!isCloudConfigValid({ ...cfg, baseUrl: '' }), '缺 Base URL => 无效');
  assert(!isCloudConfigValid({ ...cfg, model: '' }), '缺模型 => 无效');

  console.log('— callCloudStream SSE 解析 —');
  const sseChunks = [
    'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"，物流"}}]}\n\n',
    'data: {"choices":[{"delta":{}}]}\n\n',
    'data: [DONE]\n\n',
  ];
  // mock fetch
  (globalThis as any).fetch = async (_url: string, _opts: any) => {
    // 断言请求体正确组装
    const body = JSON.parse(_opts.body);
    assert(body.stream === true, '请求体 stream=true');
    assert(body.model === 'gpt-4o-mini', '请求体 model 正确');
    assert(_opts.headers.Authorization === 'Bearer sk-test', '请求头带 Bearer Key');
    assert(_opts.headers['Content-Type'] === 'application/json', '请求头 Content-Type 正确');
    return makeResponse(makeStream(sseChunks));
  };
  let got = '';
  await callCloudStream({
    config: cfg,
    messages: [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hi' },
    ],
    onText: (d) => (got += d),
  });
  assert(got === '你好，物流', `流式拼接正确（实际：${got}）`);

  console.log('— testCloudConnection 成功分支 —');
  const r1 = await testCloudConnection(cfg);
  assert(r1.ok && r1.text.includes('连接成功'), `成功：${r1.text}`);

  console.log('— testCloudConnection 配置缺失 —');
  const r2 = await testCloudConnection({ ...cfg, apiKey: '' });
  assert(!r2.ok && r2.text.includes('请先填写'), `缺配置被拦截：${r2.text}`);

  console.log('— testCloudConnection CORS/网络失败 —');
  (globalThis as any).fetch = async () => {
    throw new Error('Failed to fetch');
  };
  const r3 = await testCloudConnection(cfg);
  assert(!r3.ok && r3.text.includes('跨域'), `CORS 提示：${r3.text}`);

  console.log('— testCloudConnection HTTP 错误 —');
  (globalThis as any).fetch = async () => makeResponse(makeStream([]), false, 401);
  const r4 = await testCloudConnection(cfg);
  assert(!r4.ok && r4.text.includes('401'), `HTTP 错误透传：${r4.text}`);

  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  process.exit(fail === 0 ? 0 : 1);
})();
