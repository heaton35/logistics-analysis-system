/**
 * 高德地图 JS API 客户端（纯前端）
 * 负责：动态加载高德 JS API（含货车路径规划插件）、地名解析、货车路线规划、
 * 输入提示、以及 Key 的本地读写。全部在浏览器端完成，无需后端代理。
 */
import type { SensitivityKey } from '../core/model';

export interface PlanRouteResult {
  mode: 'truck' | 'driving';
  fallbackReason: string;
  /** 地名解析/路线层面的告警（如起讫点被解析到异地、与输入偏差较大），用于前端提示用户复核 */
  warnings?: string[];
  origin: { name: string; resolved?: string; location: string };
  destination: { name: string; resolved?: string; location: string };
  distanceKm: number;
  durationHours: number;
  tolls: number;
  tollDistanceKm: number;
  cities: string[];
  polyline: Array<[number, number]>;
  stepCount: number;
}

export interface MapKeys {
  jsKey: string;
  jsSecret: string;
  webKey: string;
}

const LS_KEY = 'logistics.config';

/**
 * 高德 Key 只从用户「系统设置」读取（存于 localStorage），不在源码/前端包中内置任何密钥。
 * 未配置时返回空字符串，由 loadAMap() 直接给出明确引导，杜绝密钥泄露与“地图未加载”的困惑。
 */
export function getMapKeys(): MapKeys {
  try {
    const c = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    return {
      jsKey: c.amapJsKey || '',
      jsSecret: c.amapJsSecret || '',
      webKey: c.amapWebKey || '',
    };
  } catch {
    return { jsKey: '', jsSecret: '', webKey: '' };
  }
}

export function setMapKeys(patch: Partial<MapKeys>) {
  const c = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
  const next = { ...c, ...patch };
  localStorage.setItem(LS_KEY, JSON.stringify(next));
}

let amapPromise: Promise<any> | null = null;

/** 动态加载高德 JS API（含货车插件），返回 AMap 全局对象 */
export function loadAMap(): Promise<any> {
  if (amapPromise) return amapPromise;
  const { jsKey, jsSecret } = getMapKeys();
  if (!jsKey) {
    return Promise.reject(new Error('未配置高德 JS API Key，请到「系统设置」填写'));
  }
  if (jsSecret) (window as any)._AMapSecurityConfig = { securityJsCode: jsSecret };
  amapPromise = new Promise((resolve, reject) => {
    if ((window as any).AMap && (window as any).AMap.Map) return resolve((window as any).AMap);
    const s = document.createElement('script');
    // 核心地图 + 地理编码 + 输入提示 + 驾车路线规划(AMap.Driving) 同步加载；
    // 货车路径规划(AMap.Truck)为独立授权服务，按需懒加载，避免未授权时拖累整张地图。
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${jsKey}&plugin=AMap.Geocoder,AMap.AutoComplete,AMap.Driving`;
    s.async = true;
    s.onload = () => {
      const AMap = (window as any).AMap;
      if (AMap && AMap.Map) resolve(AMap);
      else reject(new Error('高德 JS API 加载失败：核心对象未就绪，请确认 Key 是否为「Web端(JS API)」类型，且域名白名单已包含当前站点'));
    };
    s.onerror = () => reject(new Error('高德地图脚本加载失败，请检查网络或 Key'));
    document.head.appendChild(s);
  });
  return amapPromise;
}

/** 地名 → 经纬度；返回 [lng, lat, 解析地名, 告警]（解析与输入偏差过大时给出告警） */
function geocode(AMap: any, name: string): Promise<[number, number, string, string | null]> {
  return new Promise((resolve, reject) => {
    const geo = new AMap.Geocoder({ city: '全国' });
    geo.getLocation(name, (status: string, result: any) => {
      if (status === 'complete' && result.geocodes && result.geocodes.length) {
        // 优先选取 formattedAddress / district 包含用户输入的结果，
        // 避免 AMap 返回的首条匹配为异地（如把终点误解析到其它城市）
        const q = name.trim().toLowerCase();
        const matched = result.geocodes.filter((g: any) => {
          const fa = (g.formattedAddress || '').toLowerCase();
          const dist = (g.district || g.city || '').toLowerCase();
          return fa.includes(q) || dist.includes(q);
        });
        const pick = matched[0] || result.geocodes[0];
        const g = pick;
        const loc = g.location;
        const lng = loc?.lng ?? (typeof loc?.getLng === 'function' ? loc.getLng() : undefined);
        const lat = loc?.lat ?? (typeof loc?.getLat === 'function' ? loc.getLat() : undefined);
        // 若没有任何一条结果命中用户输入（说明被解析到了其它城市/地点），提示用户复核
        const warn =
          matched.length === 0
            ? `「${name}」未精确匹配，已按高德建议解析为「${g.formattedAddress || name}」，请确认起讫点是否正确`
            : null;
        resolve([Number(lng), Number(lat), g.formattedAddress || name, warn]);
      } else {
        reject(new Error(`无法定位「${name}」，请尝试更精确的地址（如“城市+港口/园区/县”）`));
      }
    });
  });
}

/** 按需加载货车路径规划插件（AMap.Truck 为独立授权服务，可能不可用） */
async function ensureTruck(AMap: any): Promise<boolean> {
  if (AMap.Truck) return true;
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (v: boolean) => { if (!done) { done = true; resolve(v); } };
    try {
      AMap.plugin('AMap.Truck', () => finish(!!AMap.Truck));
    } catch {
      finish(false);
    }
    // 插件回调可能不发（命名/授权问题），加超时兜底
    setTimeout(() => finish(false), 4000);
  });
}

/** 货车路径规划（优先），失败降级为驾车 */
export async function planRoute(params: {
  origin: string;
  destination: string;
  weight?: number;
  axis?: number;
  load?: number;
  policy?: number; // 路线偏好：0 高速优先/最快 1 少收费 2 最短
}): Promise<PlanRouteResult> {
  const AMap = await loadAMap();
  const [olng, olat, oName, oWarn] = await geocode(AMap, params.origin);
  const [dlng, dlat, dName, dWarn] = await geocode(AMap, params.destination);
  const originLL = new AMap.LngLat(olng, olat);
  const destLL = new AMap.LngLat(dlng, dlat);
  const warnings: string[] = [oWarn, dWarn].filter((w): w is string => !!w);

  let res: any = null;
  let mode: 'truck' | 'driving' = 'truck';
  let fallbackReason = '';

  // 货车路径规划（按需加载，未授权/未就绪则降级驾车）
  const hasTruck = await ensureTruck(AMap);
  if (hasTruck) {
    try {
      res = await new Promise<any>((resolve, reject) => {
        const truck = new AMap.Truck({ city: '全国' });
        truck.search(
          originLL,
          destLL,
          { size: 4, weight: params.weight || 49, axles: params.axis || 6, height: 4.2, policy: params.policy ?? 0 },
          (status: string, r: any) => {
            if (status === 'complete' && r.routes && r.routes.length) resolve(r);
            else reject(new Error('货车路线规划失败：' + (r?.info || status)));
          }
        );
      });
    } catch (e: any) {
      fallbackReason = e.message || '货车路线规划失败';
    }
  } else {
    fallbackReason = '未授权/未加载「货车路径规划」服务，已降级为驾车路线';
  }

  // 货车不可用 → 降级驾车
  if (!res) {
    if (!AMap.Driving) {
      throw new Error('驾车路线规划插件未加载：请确认 Key 已开通「驾车路径规划」服务（标准 JS API 插件），并刷新页面重试');
    }
    const driving = new AMap.Driving({ city: '全国', policy: params.policy ?? 0 });
    res = await new Promise<any>((resolve, reject) => {
      driving.search(originLL, destLL, (status: string, r: any) => {
        if (status === 'complete' && r.routes && r.routes.length) resolve(r);
        else reject(new Error('路线规划失败：' + (r?.info || status)));
      });
    });
    mode = 'driving';
  }

  const route = res.routes[0];
  const distanceKm = (route.distance || 0) / 1000;
  const durationHours = (route.time || 0) / 3600;
  const tolls = res.tolls || route.tolls || 0;
  const tollDistanceKm = (res.tolls_distance || route.tolls_distance || 0) / 1000;
  // 途径城市字段：Driving 顶层为 res.cities，Truck 为 res.citys（拼写不同），需兼容；
  // 部分服务城市信息下放到 step.cities，故一并聚合。同一城市会在多段重复出现，需去重。
  const rawCities = [
    ...(res.cities || res.citys || route.cities || route.citys || []),
    ...(Array.isArray(route.steps) ? route.steps.flatMap((s: any) => s?.cities || []) : []),
  ];
  const seen = new Set<string>();
  const cities: string[] = [];
  for (const c of (Array.isArray(rawCities) ? rawCities : [])) {
    const name = typeof c === 'string' ? c : c?.name || c?.city;
    if (!name) continue;
    // 归一化用于判定重复：去掉「市/区/县/省」后缀与空白，避免「天津市」与「天津」被算作两个
    const norm = String(name).replace(/(市|区|县|省|自治[区州县])$/g, '').replace(/\s+/g, '');
    const key = norm || name;
    if (seen.has(key)) continue;
    seen.add(key);
    cities.push(name);
  }
  // 完整路线折线：高德 Driving/Truck 不同服务、不同版本返回的 polyline 格式差异极大，
  // 这里做统一鲁棒解析。可能位置：route.polyline（顶层）/ route.steps[].polyline / route.steps[].path
  // 可能类型：字符串 "lng,lat;lng,lat"、字符串数组 ["lng,lat",...]、
  //           [lng,lat] 二维数组、扁平数字数组 [lng,lat,lng,lat,...]
  const collect = (p: any): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    if (!p) return out;
    if (typeof p === 'string') {
      const cleaned = p.trim();
      if (!cleaned) return out;
      const segs = cleaned.includes(';') ? cleaned.split(';') : [cleaned];
      for (const seg of segs) {
        const nums = seg.split(',').map(Number);
        for (let i = 0; i + 1 < nums.length; i += 2) {
          if (!Number.isNaN(nums[i]) && !Number.isNaN(nums[i + 1])) out.push([nums[i], nums[i + 1]]);
        }
      }
      return out;
    }
    if (Array.isArray(p)) {
      if (p.length && typeof p[0] === 'string') {
        for (const s of p) {
          const parts = String(s).split(',').map(Number);
          if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) out.push([parts[0], parts[1]]);
        }
      } else if (p.length && Array.isArray(p[0])) {
        for (const arr of p) if (arr.length >= 2) out.push([Number(arr[0]), Number(arr[1])]);
      } else if (typeof p[0] === 'number') {
        for (let i = 0; i + 1 < p.length; i += 2) out.push([Number(p[i]), Number(p[i + 1])]);
      } else if (p.length && typeof p[0] === 'object') {
        // 坐标对象数组（如高德 LngLat，或 { lng, lat } / { getLng, getLat }）
        for (const o of p) {
          if (!o) continue;
          const lng = o.lng ?? (typeof o.getLng === 'function' ? o.getLng() : undefined);
          const lat = o.lat ?? (typeof o.getLat === 'function' ? o.getLat() : undefined);
          if (lng != null && lat != null && !Number.isNaN(lng) && !Number.isNaN(lat)) out.push([Number(lng), Number(lat)]);
        }
      }
      return out;
    }
    return out;
  };

  let polyline: Array<[number, number]> = collect(route.polyline);
  if (!polyline.length && Array.isArray(route.steps)) {
    for (const step of route.steps) {
      polyline = polyline
        .concat(collect((step as any).polyline))
        .concat(collect((step as any).path));
    }
  }
  if (!polyline.length) {
    console.warn(
      '[route] 折线解析为空。route.polyline 类型:',
      typeof route.polyline,
      Array.isArray(route.polyline) ? `len=${route.polyline.length}` : '',
      '| step0.polyline 类型:',
      typeof route.steps?.[0]?.polyline,
      Array.isArray(route.steps?.[0]?.polyline) ? `len=${route.steps?.[0]?.polyline?.length}` : '',
      '| route keys:',
      Object.keys(route),
      '| step0 keys:',
      Object.keys(route.steps?.[0] || {})
    );
  }

  return {
    mode,
    fallbackReason,
    warnings,
    origin: { name: params.origin, resolved: oName, location: `${olng},${olat}` },
    destination: { name: params.destination, resolved: dName, location: `${dlng},${dlat}` },
    distanceKm,
    durationHours,
    tolls,
    tollDistanceKm,
    cities,
    polyline,
    stepCount: route.steps?.length || 0,
  };
}

/** 输入提示 */
export async function tips(keywords: string): Promise<
  Array<{ name: string; district: string; address: string; location: string }>
> {
  const AMap = await loadAMap();
  return new Promise((resolve) => {
    const ac = new AMap.AutoComplete({});
    ac.search(keywords, (status: string, res: any) => {
      if (status === 'complete' && res.tips) {
        resolve(
          res.tips
            .filter((t: any) => t.location && t.location !== '[]')
            .map((t: any) => ({
              name: t.name,
              district: t.district || '',
              address: t.address || '',
              location: Array.isArray(t.location) ? t.location.join(',') : String(t.location),
            }))
        );
      } else resolve([]);
    });
  });
}
