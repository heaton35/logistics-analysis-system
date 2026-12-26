/**
 * 顶栏筛选条 —— 业务库列表的全局筛选入口
 * ─────────────────────────────────────────
 * 能源类型 / 业务模式 / 关键词 三项常用条件直接展开；
 * 其余条件（盈亏状态、车辆数区间、排序）收进「高级筛选」浮层。
 * 状态统一来自 FilterContext，与业务库页内工具栏双向同步。
 */
import { useRef, useState } from 'react';
import { Select, Input, Popup, Button, Radio, InputNumber } from 'tdesign-react';
import { Search, ChevronDown, RotateCcw } from 'lucide-react';
import {
  useBizFilter,
  ENERGY_FILTER_OPTIONS,
  MODE_OPTIONS,
  PROFIT_OPTIONS,
  SORT_FILTER_OPTIONS,
} from '../store/FilterContext';

function AdvancedPanel({ onClose }: { onClose: () => void }) {
  const { filter, setFilter, reset, activeCount } = useBizFilter();
  const panelRef = useRef<HTMLDivElement>(null);

  return (
    <div className="ls-advfilter" ref={panelRef}>
      <div className="ls-advfilter-head">
        <span className="ls-advfilter-title">高级筛选</span>
        {activeCount > 0 && <span className="ls-advfilter-badge">{activeCount} 项生效</span>}
      </div>

      <div className="ls-advfilter-field">
        <div className="ls-advfilter-label">盈亏状态</div>
        <Radio.Group
          variant="default-filled"
          size="small"
          value={filter.profit}
          onChange={(v) => setFilter({ profit: v as string })}
        >
          {PROFIT_OPTIONS.map((o) => (
            <Radio.Button key={o.value} value={o.value}>
              {o.label}
            </Radio.Button>
          ))}
        </Radio.Group>
      </div>

      <div className="ls-advfilter-field">
        <div className="ls-advfilter-label">车辆规模（辆）</div>
        <div className="ls-advfilter-range">
          <InputNumber
            size="small"
            theme="normal"
            min={0}
            placeholder="最少"
            value={filter.vehicleMin ?? undefined}
            onChange={(v) => setFilter({ vehicleMin: v === undefined || v === null ? null : Number(v) })}
          />
          <span className="ls-advfilter-tilde">—</span>
          <InputNumber
            size="small"
            theme="normal"
            min={0}
            placeholder="最多"
            value={filter.vehicleMax ?? undefined}
            onChange={(v) => setFilter({ vehicleMax: v === undefined || v === null ? null : Number(v) })}
          />
        </div>
      </div>

      <div className="ls-advfilter-field">
        <div className="ls-advfilter-label">排序方式</div>
        <Select
          size="small"
          value={filter.sortBy}
          onChange={(v) => setFilter({ sortBy: v as string })}
          options={SORT_FILTER_OPTIONS}
          /* 下拉挂载到面板内部，避免选项点击被 Popup 判定为「外部点击」而误关闭 */
          popupProps={{ attach: () => panelRef.current || document.body }}
        />
      </div>

      <div className="ls-advfilter-foot">
        <Button
          size="small"
          variant="text"
          icon={<RotateCcw size={14} />}
          disabled={activeCount === 0}
          onClick={reset}
        >
          重置
        </Button>
        <Button size="small" theme="primary" onClick={onClose}>
          完成
        </Button>
      </div>
    </div>
  );
}

export function TopFilters() {
  const { filter, setFilter, activeCount } = useBizFilter();
  const [advOpen, setAdvOpen] = useState(false);

  return (
    <div className="ls-topbar-filters">
      <Select
        className="ls-tf-energy"
        size="small"
        value={filter.energy}
        onChange={(v) => setFilter({ energy: v as string })}
        options={ENERGY_FILTER_OPTIONS}
      />
      <Select
        className="ls-tf-mode"
        size="small"
        value={filter.mode}
        onChange={(v) => setFilter({ mode: v as string })}
        options={MODE_OPTIONS}
      />
      <Input
        className="ls-tf-search"
        size="small"
        value={filter.keyword}
        onChange={(v) => setFilter({ keyword: v as string })}
        placeholder="搜索项目/货物/线路…"
        prefixIcon={<Search size={14} />}
        clearable
      />
      <Popup
        visible={advOpen}
        onVisibleChange={setAdvOpen}
        trigger="click"
        placement="bottom-right"
        overlayClassName="ls-advfilter-pop"
        content={<AdvancedPanel onClose={() => setAdvOpen(false)} />}
      >
        <button
          type="button"
          className={`ls-tf-adv${activeCount > 0 ? ' is-active' : ''}${advOpen ? ' is-open' : ''}`}
          aria-expanded={advOpen}
        >
          <span>高级筛选</span>
          {activeCount > 0 && <span className="ls-tf-adv-badge">{activeCount}</span>}
          <ChevronDown size={12} className="ls-tf-adv-caret" />
        </button>
      </Popup>
    </div>
  );
}
