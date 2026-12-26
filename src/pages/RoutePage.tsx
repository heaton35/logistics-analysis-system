/**
 * 路线规划 —— 高德货车路径规划，自动获取单边运距
 * 对应需求 1
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Input, MessagePlugin, Tag, Alert, Loading, Radio } from 'tdesign-react';
import { SearchIcon, SwapIcon, LocationIcon, RocketIcon } from 'tdesign-icons-react';
import { Route as RouteIcon, Clock, BadgeDollarSign, MapPin, MapPinned, List, Map } from 'lucide-react';
import { useScenario } from '../store/ScenarioContext';
import { Card, Kpi } from '../components/ui/Primitives';
import { api, type RouteResult } from '../api/logistics';
import { loadAMap } from '../api/amapClient';
import { num, yuan } from '../utils/format';

interface Tip { name: string; district: string; address: string; location: string }

export function RoutePage({ onGoWorkbench }: { onGoWorkbench: () => void }) {
  const { lastRoute, applyRoute, scenario } = useScenario();
  const [origin, setOrigin] = useState(scenario.origin || '');
  const [dest, setDest] = useState(scenario.destination || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RouteResult | null>(lastRoute);
  const [mapReady, setMapReady] = useState<boolean | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  // 路线偏好：0 高速优先/最快  1 少收费(偏向国道低速)  2 最短距离
  const [policy, setPolicy] = useState<number>(0);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<any>(null);

  // 尝试加载高德 JS 地图（可选，无 Key 时降级为纯文字结果）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const AMap = await loadAMap();
        if (cancelled) return;
        mapObj.current = new AMap.Map(mapRef.current, { zoom: 5, center: [104, 36] });
        setMapReady(true);
        // 地图就绪后，若已有路线结果则立即补画
        if (lastRoute && mapObj.current) drawRoute(lastRoute as RouteResult);
      } catch (e: any) {
        setMapReady(false);
        setMapError(e?.message || '地图加载失败');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const drawRoute = (r: RouteResult) => {
    const AMap = (window as any).AMap;
    if (!AMap || !mapObj.current) return;
    mapObj.current.clearMap();
    const path = r.polyline.map(([lng, lat]) => [lng, lat]);
    const esc = (s: string) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] as string));
    if (path.length) {
      const line = new AMap.Polyline({ path, strokeColor: '#3b82f6', strokeWeight: 6, strokeOpacity: 0.9 });
      mapObj.current.add(line);
      const [olng, olat] = r.origin.location.split(',').map(Number);
      const [dlng, dlat] = r.destination.location.split(',').map(Number);
      // 起点：蓝色；终点：红色并常显地名，避免与起点混淆
      const startMarker = new AMap.Marker({
        position: [olng, olat],
        content: `<div style="background:#2563eb;color:#fff;padding:3px 9px;border-radius:11px;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.35)">起 · ${esc(r.origin.name)}</div>`,
        offset: new AMap.Pixel(-28, -14),
        zIndex: 100,
      });
      const endMarker = new AMap.Marker({
        position: [dlng, dlat],
        content: `<div style="background:#dc2626;color:#fff;padding:3px 9px;border-radius:11px;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.35)">终 · ${esc(r.destination.name)}</div>`,
        offset: new AMap.Pixel(-28, -14),
        zIndex: 100,
      });
      mapObj.current.add(startMarker);
      mapObj.current.add(endMarker);
      // 自动缩放（无参形式最稳妥，AMap 2.0 三参写法语义不稳定）
      mapObj.current.setFitView();
    }
  };

  const fitRoute = () => {
    if (mapObj.current) mapObj.current.setFitView();
  };
  const focusDest = () => {
    if (!mapObj.current || !result) return;
    const [lng, lat] = result.destination.location.split(',').map(Number);
    mapObj.current.setZoomAndCenter(9, [lng, lat]);
  };

  const plan = async () => {
    if (!origin.trim() || !dest.trim()) { MessagePlugin.warning('请输入起点和终点'); return; }
    setLoading(true);
      try {
        const r = await api.route({ origin: origin.trim(), destination: dest.trim(), load: scenario.outbound.loadTons, policy });
        setResult(r);
      if (mapObj.current) drawRoute(r);
      MessagePlugin.success(r.mode === 'truck' ? '货车路线规划成功' : '已按驾车路线估算（货车路线不可用）');
    } catch (e: any) {
      MessagePlugin.error('规划失败：' + e.message);
    } finally {
      setLoading(false);
    }
  };

  const swap = () => { setOrigin(dest); setDest(origin); };

  const apply = () => {
    if (!result) return;
    applyRoute(result);
    const tollTip = result.tolls > 0 ? `、预估过路费 ${yuan(result.tolls, 0)} 元` : '';
    MessagePlugin.success(`已回填单边运距 ${result.distanceKm} 公里${tollTip}到测算工作台`);
    onGoWorkbench();
  };

  return (
    <div className="ls-content-narrow">
      <Card title="货车路线规划" icon={<MapPinned size={16} />} style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="ls-field-label" style={{ marginBottom: 6 }}>起点</div>
            <Input value={origin} onChange={setOrigin} placeholder="如：某钢铁基地 / 天津市" clearable
              prefixIcon={<LocationIcon />} onEnter={plan} />
          </div>
          <Button shape="square" variant="outline" onClick={swap} style={{ marginBottom: 1 }}><SwapIcon /></Button>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="ls-field-label" style={{ marginBottom: 6 }}>终点</div>
            <Input value={dest} onChange={setDest} placeholder="如：天津港 / 曹妃甸港" clearable
              prefixIcon={<LocationIcon />} onEnter={plan} />
          </div>
          <Button theme="primary" icon={<SearchIcon />} loading={loading} onClick={plan} style={{ marginBottom: 1 }}>规划路线</Button>
        </div>
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="ls-field-label" style={{ marginBottom: 0 }}>路线偏好</span>
          <Radio.Group value={policy} onChange={(v: any) => setPolicy(Number(v))} variant="default-filled">
            <Radio.Button value={0}>高速优先</Radio.Button>
            <Radio.Button value={1}>少收费(偏低速)</Radio.Button>
            <Radio.Button value={2}>最短距离</Radio.Button>
          </Radio.Group>
        </div>
        <div style={{ marginTop: 10, fontSize: 12 }} className="ls-muted">
          按六轴重型货车（总重 49 吨）测算，优先货车专用路线；若未配置高德 Key，请到「系统设置」填写。
        </div>
      </Card>

      {result && (
        <>
          <div className="ls-kpi-grid cols-4" style={{ marginBottom: 18 }}>
            <Kpi label="单边运距" value={num(result.distanceKm, 1)} unit="公里" accent="var(--td-brand-color)"
              icon={<RouteIcon size={18} />}
              hint={result.mode === 'truck' ? '货车专用路线' : '驾车路线估算'} />
            <Kpi label="预计单程耗时" value={result.durationHours.toFixed(1)} unit="小时" accent="#8b5cf6" icon={<Clock size={18} />} />
            <Kpi label="预估过路费" value={result.tolls > 0 ? yuan(result.tolls, 0) : '—'} accent="#f59e0b"
              icon={<BadgeDollarSign size={18} />}
              hint={result.tolls > 0 ? `收费里程 ${result.tollDistanceKm} 公里` : '高德未返回收费信息'} />
            <Kpi label="途经城市" value={result.cities.length} unit="个" accent="#06b6d4"
              icon={<MapPin size={18} />}
              hint={result.cities.slice(0, 3).join(' · ') || '—'} />
          </div>

          {result.mode === 'driving' && (
            <Alert theme="warning" style={{ marginBottom: 16 }}
              message="货车专用路径规划不可用，已降级为驾车路线估算，实际货车里程与限行可能有差异。" />
          )}

          {result.warnings && result.warnings.length > 0 && (
            <Alert theme="warning" style={{ marginBottom: 16 }}
              message={<div style={{ lineHeight: 1.7 }}>
                {result.warnings.map((w, i) => <div key={i}>· {w}</div>)}
              </div>} />
          )}

          <Card title="路线详情" icon={<List size={16} />} style={{ marginBottom: 18 }}
            extra={<Button theme="primary" icon={<RocketIcon />} onClick={apply}>回填到测算工作台</Button>}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
              <div>
                <Tag theme="primary" variant="light" size="large">起 · {result.origin.name}</Tag>
                <div style={{ fontSize: 11, color: '#888', marginTop: 4 }}>
                  高德解析：{result.origin.resolved || '—'}（{result.origin.location}）
                </div>
              </div>
              <span className="ls-muted">→</span>
              <div>
                <Tag theme="success" variant="light" size="large">终 · {result.destination.name}</Tag>
                <div style={{ fontSize: 11, color: '#888', marginTop: 4 }}>
                  高德解析：{result.destination.resolved || '—'}（{result.destination.location}）
                </div>
              </div>
            </div>
            {result.cities.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {result.cities.map((c) => <Tag key={c} variant="outline">{c}</Tag>)}
              </div>
            )}
          </Card>
        </>
      )}

      {/* 地图容器 */}
      <Card title="路线地图" icon={<Map size={16} />} noPad
        extra={result ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="small" variant="outline" onClick={fitRoute}>适应全图</Button>
            <Button size="small" variant="outline" onClick={focusDest}>定位终点</Button>
          </div>
        ) : undefined
      }>
        <div style={{ position: 'relative' }}>
          <div ref={mapRef} style={{ width: '100%', height: 420, borderRadius: '0 0 14px 14px', overflow: 'hidden' }} />
          {mapReady === false && (
            <div className="ls-empty" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 16 }}>
              <div style={{ fontSize: 15, marginBottom: 6 }}>地图未加载</div>
              {mapError && (
                <div style={{ fontSize: 12, color: '#d54941', marginBottom: 8, wordBreak: 'break-all' }}>{mapError}</div>
              )}
              <div style={{ fontSize: 13, lineHeight: 1.7 }}>
                排查要点：<br/>
                1. 高德 Key 须为「Web端(JS API)」类型（非 Web服务），并在「系统设置」中填写；<br/>
                2. 控制台「域名白名单」需包含当前站点 <code>{typeof window !== 'undefined' ? window.location.hostname : '本站点'}</code>；<br/>
                3. 安全密钥（Secret）须与本 Key 配对。<br/>
                以上均不影响运距、过路费等测算数据的获取。
              </div>
            </div>
          )}
          {mapReady === null && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <Loading text="地图加载中…" />
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
