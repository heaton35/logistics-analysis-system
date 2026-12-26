/**
 * 业务模式显示名 —— 全系统单一数据源。
 *
 * 命名口径（勿在其他文件重复实现）：
 *   长途 + 往返都载货 -> 「长途（往返载货）」
 *   长途 + 仅去程载货 -> 「长途（单程载货）」
 *   短驳（恒为去程载货、返程空驶） -> 「短驳（单程载货）」
 *
 * 注意「单程载货」只描述**收入侧**（几程有货），不代表里程只算单边：
 * 车辆必须开回，里程 / 能耗 / 过路费恒按往返计（见 core/model.ts）。
 */
import type { BusinessMode, Scenario } from '../core/types';

/** 只需要模式与返程载货标记，便于传入完整 Scenario 或轻量对象 */
export type ModeLike = Pick<Scenario, 'mode'> & Partial<Pick<Scenario, 'longHaulReturnLoaded'>>;

/** 业务模式基础名（不含载货口径）：长途 / 短驳 */
export function modeBaseLabel(mode: BusinessMode): string {
  return mode === 'shuttle' ? '短驳' : '长途';
}

/** 载货口径名：往返载货 / 单程载货 */
export function cargoDirectionLabel(b: ModeLike): string {
  // 短驳恒为单程载货（返程空驶）；长途按开关判定，缺省（旧数据）视为往返载货
  if (b.mode === 'shuttle') return '单程载货';
  return b.longHaulReturnLoaded !== false ? '往返载货' : '单程载货';
}

/** 完整业务模式名：长途（往返载货）/ 长途（单程载货）/ 短驳（单程载货） */
export function modeLabel(b: ModeLike): string {
  return `${modeBaseLabel(b.mode)}（${cargoDirectionLabel(b)}）`;
}

/** 中点分隔写法，用于标识条 / 面包屑：长途 · 往返载货 */
export function modeLabelDot(b: ModeLike): string {
  return `${modeBaseLabel(b.mode)} · ${cargoDirectionLabel(b)}`;
}
