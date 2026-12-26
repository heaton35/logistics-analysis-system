/**
 * 数值输入字段（受控），支持后缀单位、派生值提示、步进
 */
import { InputNumber, Tooltip } from 'tdesign-react';
import { HelpCircleIcon } from 'tdesign-icons-react';

export function NumField({
  label,
  value,
  onChange,
  suffix,
  step,
  min = 0,
  max,
  decimalPlaces,
  derived,
  tip,
  disabled,
  labelBold,
  valueEmphasis,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  suffix?: string;
  step?: number;
  min?: number;
  max?: number;
  decimalPlaces?: number;
  derived?: string;
  tip?: string;
  disabled?: boolean;
  /** 标题加粗（如关键中标单价） */
  labelBold?: boolean;
  /** 文本框内数值重点显示：更大字号 + 加粗 + 主题色 */
  valueEmphasis?: boolean;
}) {
  return (
    <div className="ls-field">
      <div className="ls-field-label">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: labelBold ? 700 : undefined }}>
          {label}
          {tip && (
            <Tooltip content={tip} placement="top">
              <HelpCircleIcon size="14px" style={{ color: 'var(--td-text-color-placeholder)', cursor: 'help' }} />
            </Tooltip>
          )}
        </span>
        {suffix && <span className="ls-field-suffix">{suffix}</span>}
      </div>
      <InputNumber
        value={Number.isNaN(value) ? '' : value}
        onChange={(v) => {
          // 清空时回传 NaN（模型层 num() 会安全回落为 0），避免强制显示 0 打断录入
          if (v === '' || v === null || v === undefined) onChange(NaN);
          else onChange(Number(v));
        }}
        theme="column"
        size="medium"
        min={min}
        max={max}
        step={step ?? 1}
        decimalPlaces={decimalPlaces}
        disabled={disabled}
        className={valueEmphasis ? 'ls-num-emphasis' : undefined}
        style={{ width: '100%' }}
      />
      {derived && <div className="ls-field-derived">{derived}</div>}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  suffix,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  suffix?: string;
}) {
  return (
    <div className="ls-field">
      <div className="ls-field-label">
        <span>{label}</span>
        {suffix && <span className="ls-field-suffix">{suffix}</span>}
      </div>
      <input
        className="ls-text-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          height: 36,
          padding: '0 12px',
          borderRadius: 6,
          border: '1px solid var(--td-component-border)',
          background: 'var(--td-bg-color-container)',
          color: 'var(--td-text-color-primary)',
          fontSize: 14,
          outline: 'none',
        }}
      />
    </div>
  );
}
