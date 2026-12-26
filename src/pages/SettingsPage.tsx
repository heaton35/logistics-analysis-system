/**
 * 系统设置 —— 高德 Key 配置 / 测算参数
 * 配置存于浏览器 localStorage，纯前端自包含模式下路线规划与地图直接生效。
 */
import { useState, useEffect } from 'react';
import { Button, Input, MessagePlugin, Alert, Tag, Radio, Select, Slider } from 'tdesign-react';
import { SaveIcon, LinkIcon, RefreshIcon } from 'tdesign-icons-react';
import { Settings as SettingsIcon, Navigation, SlidersHorizontal, Sparkles, Info } from 'lucide-react';
import { Card } from '../components/ui/Primitives';
import { api } from '../api/logistics';
import { loadAMap, getMapKeys } from '../api/amapClient';
import { useAssistant } from '../store/AssistantContext';
import type { AiConfig } from '../store/AssistantContext';
import { PROVIDER_PRESETS, testCloudConnection } from '../api/llmClient';

export function SettingsPage() {
  const [jsKey, setJsKey] = useState('');
  const [jsSecret, setJsSecret] = useState('');
  const [webKey, setWebKey] = useState('');
  const [tollRate, setTollRate] = useState('3.099');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // AI 智能助手配置（云端大模型 API）
  const { aiConfig, setAiConfig } = useAssistant();
  const [aiForm, setAiForm] = useState<AiConfig>(() => ({ ...aiConfig }));
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // 切换 provider 预设时自动填充 API 地址与默认模型（保留已填的 Key）
  const onProviderChange = (p: NonNullable<AiConfig['provider']>) => {
    const preset = PROVIDER_PRESETS[p];
    setAiForm((f) => ({ ...f, provider: p, baseUrl: preset.baseUrl, model: preset.model || f.model }));
  };

  const saveAi = () => {
    setAiSaving(true);
    try {
      setAiConfig({ ...aiForm });
      MessagePlugin.success('AI 配置已保存到本地（浏览器）');
    } catch (e: any) {
      MessagePlugin.error('保存失败：' + e.message);
    } finally {
      setAiSaving(false);
    }
  };

  const testAi = async () => {
    setAiTesting(true);
    setAiTestMsg(null);
    const r = await testCloudConnection(aiForm);
    setAiTestMsg(r);
    setAiTesting(false);
  };

  // 进入页面时从 localStorage 读取已保存的原始配置回填
  useEffect(() => {
    const k = getMapKeys();
    setJsKey(k.jsKey);
    setJsSecret(k.jsSecret);
    setWebKey(k.webKey);
    const cfg = JSON.parse(localStorage.getItem('logistics.config') || '{}');
    if (cfg.tollRatePerKm != null) setTollRate(String(cfg.tollRatePerKm));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.saveConfig({
        amapJsKey: jsKey,
        amapJsSecret: jsSecret,
        amapWebKey: webKey,
        tollRatePerKm: Number(tollRate) || 3.099,
      });
      MessagePlugin.success('已保存到本地（浏览器）');
    } catch (e: any) {
      MessagePlugin.error('保存失败：' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const testConn = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      // 先写入最新 Key 再测试，确保用刚刚填写的值
      await api.saveConfig({
        amapJsKey: jsKey,
        amapJsSecret: jsSecret,
        amapWebKey: webKey,
        tollRatePerKm: Number(tollRate) || 3.099,
      });
      const AMap = await loadAMap();
      // 用地理编码验证 Key 与货车插件可用
      await new Promise<void>((resolve, reject) => {
        const geo = new AMap.Geocoder();
        geo.getLocation('北京市', (status: string) => {
          if (status === 'complete') resolve();
          else reject(new Error('地理编码失败，Key 可能无效或无权限'));
        });
      });
      setTestMsg({ ok: true, text: '连接成功：高德 JS API 与路径规划插件可用' });
    } catch (e: any) {
      setTestMsg({ ok: false, text: e.message || '连接失败' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="ls-content-narrow">
      <Card title="高德地图配置" icon={<Navigation size={16} />} style={{ marginBottom: 18 }}
        extra={<Tag theme="primary" variant="light">路线规划 · 地图显示</Tag>}>
        <div className="ls-field-grid" style={{ marginBottom: 12 }}>
          <div className="ls-field">
            <div className="ls-field-label"><span>高德 JS API Key</span></div>
            <Input value={jsKey} onChange={setJsKey} placeholder="用于地图显示与货车路径规划" />
          </div>
          <div className="ls-field">
            <div className="ls-field-label"><span>JS API 安全密钥（Secret）</span></div>
            <Input value={jsSecret} onChange={setJsSecret} placeholder="高德控制台「安全密钥」" type="password" />
          </div>
        </div>
        <div className="ls-field" style={{ marginBottom: 12 }}>
          <div className="ls-field-label"><span>WebService Key（可选）</span></div>
          <Input value={webKey} onChange={setWebKey} placeholder="预留，当前前端直连 JS API 无需此项" />
        </div>
        <Alert
          theme="info"
          style={{ marginBottom: 14 }}
          message="申请地址：高德开放平台 → 创建「Web端(JS API)」应用。JS Key 与 Secret 需成对填写。未配置时，路线规划显示「地图未加载」提示，不影响其余测算。"
        />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Button theme="primary" icon={<SaveIcon />} loading={saving} onClick={save}>保存配置</Button>
          <Button theme="default" variant="outline" icon={<LinkIcon />} loading={testing} onClick={testConn}>测试连接</Button>
        </div>
        {testMsg && (
          <div style={{ marginTop: 12 }}>
            <Alert theme={testMsg.ok ? 'success' : 'error'} message={testMsg.text} />
          </div>
        )}
      </Card>

      <Card title="测算参数" icon={<SlidersHorizontal size={16} />} style={{ marginBottom: 18 }}>
        <div className="ls-field-grid">
          <div className="ls-field">
            <div className="ls-field-label"><span>六轴货车通行费率（元/公里）</span></div>
            <Input value={tollRate} onChange={setTollRate} suffix="元/km" />
          </div>
        </div>
        <div className="ls-muted" style={{ fontSize: 12, marginTop: 8 }}>
          默认 3.099 元/公里（国标六轴货车高速通行费基准），可按实际路段政策调整。
        </div>
      </Card>

      <Card title="AI 智能助手配置" icon={<Sparkles size={16} />} style={{ marginBottom: 18 }}
        extra={<Tag theme="primary" variant="light">对话引擎</Tag>}>
        <div className="ls-field" style={{ marginBottom: 14 }}>
          <div className="ls-field-label"><span>运行模式</span></div>
          <Radio.Group value={aiForm.mode} onChange={(v: any) => setAiForm((f) => ({ ...f, mode: v }))}>
            <Radio value="local">本地规则问答</Radio>
            <Radio value="cloud">云端大模型 API</Radio>
            <Radio value="auto">自动（云端优先）</Radio>
          </Radio.Group>
          <div className="ls-muted" style={{ fontSize: 12, marginTop: 6 }}>
            本地规则问答：内置规则，离线可用；云端大模型 API：调用你自己的大模型（无需后端）；自动：优先云端，其次本机后端，最后本地规则。
          </div>
        </div>

        {aiForm.mode !== 'local' && (
          <>
            <div className="ls-field-grid" style={{ marginBottom: 12 }}>
              <div className="ls-field">
                <div className="ls-field-label"><span>服务提供商</span></div>
                <Select
                  value={aiForm.provider}
                  onChange={(v: any) => onProviderChange(v)}
                  options={[
                    { value: 'openai', label: PROVIDER_PRESETS.openai.label },
                    { value: 'deepseek', label: PROVIDER_PRESETS.deepseek.label },
                    { value: 'custom', label: PROVIDER_PRESETS.custom.label },
                  ]}
                />
              </div>
              <div className="ls-field">
                <div className="ls-field-label"><span>模型名称</span></div>
                <Input
                  value={aiForm.model}
                  onChange={(v: any) => setAiForm((f) => ({ ...f, model: v }))}
                  placeholder={aiForm.provider === 'deepseek' ? 'deepseek-chat' : 'gpt-4o-mini'}
                />
              </div>
            </div>

            <div className="ls-field" style={{ marginBottom: 12 }}>
              <div className="ls-field-label"><span>API 地址（Base URL）</span></div>
              <Input
                value={aiForm.baseUrl}
                onChange={(v: any) => setAiForm((f) => ({ ...f, baseUrl: v }))}
                placeholder="https://api.openai.com/v1"
              />
            </div>

            <div className="ls-field" style={{ marginBottom: 12 }}>
              <div className="ls-field-label"><span>API Key</span></div>
              <Input
                value={aiForm.apiKey}
                onChange={(v: any) => setAiForm((f) => ({ ...f, apiKey: v }))}
                type="password"
                placeholder="sk-..."
              />
            </div>

            <div className="ls-field" style={{ marginBottom: 12 }}>
              <div className="ls-field-label"><span>温度（Temperature）：{aiForm.temperature.toFixed(1)}</span></div>
              <Slider
                value={aiForm.temperature}
                onChange={(v: any) => setAiForm((f) => ({ ...f, temperature: v }))}
                min={0}
                max={1}
                step={0.1}
              />
            </div>

            <Alert
              theme="warning"
              style={{ marginBottom: 14 }}
              message="API Key 仅保存在你本机浏览器（localStorage），不会上传到任何服务器；请使用支持浏览器跨域（CORS）的网关/代理地址，否则会因跨域被拦截。"
            />
          </>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {aiForm.mode !== 'local' && (
            <Button theme="default" variant="outline" icon={<LinkIcon />} loading={aiTesting} onClick={testAi}>
              测试连接
            </Button>
          )}
          <Button theme="primary" icon={<SaveIcon />} loading={aiSaving} onClick={saveAi}>
            保存 AI 配置
          </Button>
        </div>
        {aiTestMsg && (
          <div style={{ marginTop: 12 }}>
            <Alert theme={aiTestMsg.ok ? 'success' : 'error'} message={aiTestMsg.text} />
          </div>
        )}
      </Card>

      <Card title="关于 AI 智能助手" icon={<Info size={16} />} noPad>
        <div style={{ padding: '16px 20px', fontSize: 13, lineHeight: 1.8 }}>
          <p style={{ margin: '0 0 8px' }}>
            除<strong>本地规则问答</strong>（基于实时测算数据，可回答利润、能源对比、吨公里价、过路费、敏感性等问题）外，你可在上方<strong>配置自己的云端大模型 API</strong>（OpenAI 兼容协议），直接由前端调用，无需部署后端即可获得更强的智能分析与对话能力。
          </p>
          <p style={{ margin: 0 }}>
            在本机执行 <code>npm run dev</code> 启动后端（已配置 CodeBuddy 凭证）时，还可启用本机后端 AI（Claude）。运行模式选择「自动」即可按 云端 → 本机后端 → 本地规则 的顺序智能降级。
          </p>
        </div>
      </Card>
    </div>
  );
}
