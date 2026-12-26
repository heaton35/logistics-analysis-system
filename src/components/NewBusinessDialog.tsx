/**
 * 新建 / 编辑业务向导
 * ─────────────────────────────────────────
 * 两步式表单：① 项目信息 → ② 线路与货物
 * 关键信息录入完成后一键生成完整测算方案（其余参数取该能源类型的行业默认值），
 * 直接进入「测算工作台」查看初步测算结果，用户再按实际情况微调。
 */
import { useEffect, useMemo, useState } from 'react';
import { Dialog, Steps, Radio, Button, Input, Textarea, MessagePlugin, Tag } from 'tdesign-react';
import { NumField, TextField } from './ui/NumField';
import { energyColor, energyLabel } from './ui/Primitives';
import { createDefaultScenario, switchEnergy, calculate } from '../core/model';
import { ENERGY_PRESETS, VEHICLE_PRESETS } from '../core/energy';
import { CARGO_TYPES, PRESET_SCENARIOS } from '../core/presets';
import type { Scenario, EnergyType, BusinessMode } from '../core/types';
import { yuan, num } from '../utils/format';
import { modeLabel } from '../utils/modeLabel';
import { ClipboardList, Check } from 'lucide-react';

const { StepItem } = Steps;
const ENERGY_TYPES: EnergyType[] = ['hydrogen', 'lng', 'diesel', 'electric'];

interface FormState {
  projectName: string;
  mode: BusinessMode;
  returnLoaded: boolean;
  energyType: EnergyType;
  vehicleCount: number;
  workDaysPerMonth: number;
  roundTripDays: number;
  origin: string;
  destination: string;
  oneWayDistanceKm: number;
  outCargo: string;
  outPrice: number;
  outTons: number;
  inCargo: string;
  inPrice: number;
  inTons: number;
  tollPerTrip: number;
  tollExemption: number;
  driverPayPerTrip: number;
  remark: string;
}

const EMPTY: FormState = {
  projectName: '',
  mode: 'longHaul',
  returnLoaded: true,
  energyType: 'hydrogen',
  vehicleCount: 1,
  workDaysPerMonth: 30,
  roundTripDays: 4,
  origin: '',
  destination: '',
  oneWayDistanceKm: 1166,
  outCargo: '焦炭',
  outPrice: 270,
  outTons: 32,
  inCargo: '铁矿石',
  inPrice: 168,
  inTons: 32,
  tollPerTrip: 1800,
  tollExemption: 1100,
  driverPayPerTrip: 900,
  remark: '',
};

/** 短驳业务的经验默认值（与长途差异较大，切换模式时自动套用） */
const SHUTTLE_DEFAULTS: Partial<FormState> = {
  roundTripDays: 0.5,
  oneWayDistanceKm: 66,
  outCargo: '工业盐',
  outPrice: 35,
  outTons: 32,
  tollPerTrip: 300,
  tollExemption: 0,
  driverPayPerTrip: 200,
};

function fromScenario(s: Scenario): FormState {
  return {
    projectName: s.projectName,
    mode: s.mode,
    returnLoaded: s.longHaulReturnLoaded !== false,
    energyType: s.energy.type,
    vehicleCount: s.vehicleCount,
    workDaysPerMonth: s.workDaysPerMonth,
    roundTripDays: s.roundTripDays,
    origin: s.origin,
    destination: s.destination,
    oneWayDistanceKm: s.oneWayDistanceKm,
    outCargo: s.outbound.cargoName,
    outPrice: s.outbound.unitPrice,
    outTons: s.outbound.loadTons,
    inCargo: s.inbound.cargoName,
    inPrice: s.inbound.unitPrice,
    inTons: s.inbound.loadTons,
    tollPerTrip: s.toll.manualPerTrip,
    tollExemption: s.toll.exemptionPerTrip,
    driverPayPerTrip: s.cost.driverPayPerTrip,
    remark: s.remark || '',
  };
}

/** 由表单生成完整测算方案（基于该能源类型的行业默认参数补全其余字段） */
function toScenario(f: FormState, base?: Scenario | null): Scenario {
  const short = (v: string) => (v || '').replace(/^中国/, '').slice(0, 12);
  let s: Scenario = base
    ? base.energy.type === f.energyType
      ? { ...base }
      : switchEnergy(base, f.energyType)
    : createDefaultScenario({ energy: { ...ENERGY_PRESETS[f.energyType] } });

  const isLong = f.mode === 'longHaul';
  const routeOut = f.origin && f.destination ? `${short(f.origin)}-${short(f.destination)}` : '去程';
  const routeIn = f.origin && f.destination ? `${short(f.destination)}-${short(f.origin)}` : '返程';

  s = {
    ...s,
    projectName: f.projectName.trim() || '未命名业务',
    mode: f.mode,
    longHaulReturnLoaded: isLong ? f.returnLoaded : true,
    vehicleCount: f.vehicleCount,
    workDaysPerMonth: f.workDaysPerMonth,
    roundTripDays: f.roundTripDays,
    origin: f.origin,
    destination: f.destination,
    oneWayDistanceKm: f.oneWayDistanceKm,
    outbound: { key: 'outbound', routeName: routeOut, cargoName: f.outCargo, unitPrice: f.outPrice, loadTons: f.outTons },
    inbound:
      isLong && f.returnLoaded
        ? { key: 'inbound', routeName: routeIn, cargoName: f.inCargo, unitPrice: f.inPrice, loadTons: f.inTons }
        : { key: 'inbound', routeName: '返程空驶', cargoName: '—', unitPrice: 0, loadTons: 0 },
    toll: { ...s.toll, autoCalc: false, manualPerTrip: f.tollPerTrip, exemptionPerTrip: f.tollExemption },
    cost: { ...s.cost, driverPayPerTrip: f.driverPayPerTrip },
    remark: f.remark,
  };
  return s;
}

export function NewBusinessDialog({
  visible,
  mode = 'create',
  initial,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  mode?: 'create' | 'edit';
  initial?: Scenario | null;
  onClose: () => void;
  onSubmit: (s: Scenario) => void;
}) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<FormState>(EMPTY);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [importedTemplate, setImportedTemplate] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setStep(0);
    setF(initial ? fromScenario(initial) : EMPTY);
    setImportedTemplate(null);
  }, [visible, initial]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));

  const isLong = f.mode === 'longHaul';
  const showInbound = isLong && f.returnLoaded;

  /** 切换业务模式时套用该模式的经验默认值（仅新建、且用户未改过线路信息时） */
  const changeMode = (m: BusinessMode) => {
    setF((p) => {
      if (mode === 'edit') return { ...p, mode: m };
      return m === 'shuttle'
        ? { ...p, mode: m, ...SHUTTLE_DEFAULTS }
        : { ...p, mode: m, roundTripDays: EMPTY.roundTripDays, oneWayDistanceKm: EMPTY.oneWayDistanceKm,
            outCargo: EMPTY.outCargo, outPrice: EMPTY.outPrice, tollPerTrip: EMPTY.tollPerTrip,
            tollExemption: p.energyType === 'hydrogen' ? EMPTY.tollExemption : 0,
            driverPayPerTrip: EMPTY.driverPayPerTrip };
    });
  };

  const changeEnergyType = (t: EnergyType) => {
    setF((p) => ({ ...p, energyType: t, tollExemption: t === 'hydrogen' ? p.tollExemption || 1100 : 0 }));
  };

  // 实时预览：按当前表单即时测算，让用户在创建前就看到大致结果
  const preview = useMemo(() => {
    try {
      return calculate(toScenario(f, mode === 'edit' ? initial : null));
    } catch {
      return null;
    }
  }, [f, mode, initial]);

  const next = () => {
    if (!f.projectName.trim()) {
      MessagePlugin.warning('请先填写业务名称');
      return;
    }
    setStep(1);
  };

  const submit = () => {
    if (!f.projectName.trim()) {
      MessagePlugin.warning('请先填写业务名称');
      setStep(0);
      return;
    }
    if (f.oneWayDistanceKm <= 0) {
      MessagePlugin.warning('单边运距需大于 0');
      return;
    }
    if (f.outPrice <= 0 || f.outTons <= 0) {
      MessagePlugin.warning('去程运价与单趟运输量需大于 0');
      return;
    }
    onSubmit(toScenario(f, mode === 'edit' ? initial : null));
  };

  return (
    <>
      <Dialog
        header={mode === 'edit' ? '编辑业务信息' : '新建业务'}
      visible={visible}
      onClose={onClose}
      width={720}
      destroyOnClose
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="ls-muted" style={{ fontSize: 12, flex: 1, textAlign: 'left' }}>
            {preview && (
              <>
                初步测算：单车月净利{' '}
                <b style={{ color: preview.netProfitPerVehicle >= 0 ? 'var(--profit-up)' : 'var(--profit-down)' }}>
                  {yuan(preview.netProfitPerVehicle, 0)}
                </b>
                　·　月收入 {yuan(preview.totalRevenue, 0)}　·　月趟次 {num(preview.monthlyTrips, 1)}
              </>
            )}
          </div>
          <Button theme="default" variant="outline" onClick={onClose}>
            取消
          </Button>
          {step === 1 && (
            <Button theme="default" onClick={() => setStep(0)}>
              上一步
            </Button>
          )}
          {step === 0 ? (
            <Button theme="primary" onClick={next}>
              下一步
            </Button>
          ) : (
            <Button theme="primary" onClick={submit}>
              {mode === 'edit' ? '保存修改' : '完成并进入测算'}
            </Button>
          )}
        </div>
      }
    >
      <Steps current={step} style={{ marginBottom: 22 }} onChange={(v) => setStep(Number(v))}>
        <StepItem title="项目信息" content="名称 · 模式 · 能源 · 运力" />
        <StepItem title="线路与货物" content="起讫点 · 运距 · 运价" />
      </Steps>

      {step === 0 ? (
        <div>
          {/* 一键导入业务模板 */}
          <div className="ls-tpl-banner">
            <div className="ls-tpl-banner-text">
              <ClipboardList size={16} style={{ color: 'var(--td-brand-color)' }} />
              <span>
                想要快速开始？可从内置业务模板（虚构示例数据）一键导入，再按实际数据微调。
              </span>
            </div>
            <Button
              theme="default"
              variant="outline"
              icon={<ClipboardList size={15} />}
              onClick={() => setTemplateOpen(true)}
            >
              导入模板
            </Button>
          </div>
          {importedTemplate && (
            <div className="ls-tpl-imported">
              <Check size={14} style={{ color: 'var(--profit-up)' }} />
              已套用模板：<b>{importedTemplate}</b>，可在下方修改后继续
            </div>
          )}

          <div className="ls-field" style={{ marginBottom: 16, marginTop: 14 }}>
            <div className="ls-field-label">
              <span>
                业务名称 <span style={{ color: 'var(--profit-up)' }}>*</span>
              </span>
            </div>
            <Input
              value={f.projectName}
              onChange={(v) => set('projectName', v as string)}
              placeholder="如：A 钢厂-B 港 焦炭长途"
              maxlength={40}
              autofocus
            />
          </div>

          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 16 }}>
            <div>
              <div className="ls-field-label" style={{ marginBottom: 6 }}>
                业务模式
              </div>
              <Radio.Group variant="default-filled" value={f.mode} onChange={(v) => changeMode(v as BusinessMode)}>
                <Radio.Button value="longHaul">长途</Radio.Button>
                <Radio.Button value="shuttle">短驳</Radio.Button>
              </Radio.Group>
            </div>
            {isLong && (
              <div>
                <div className="ls-field-label" style={{ marginBottom: 6 }}>
                  返程是否载货
                </div>
                <Radio.Group
                  variant="default-filled"
                  value={f.returnLoaded ? 'y' : 'n'}
                  onChange={(v) => set('returnLoaded', v === 'y')}
                >
                  <Radio.Button value="y">往返都载货</Radio.Button>
                  <Radio.Button value="n">仅去程载货</Radio.Button>
                </Radio.Group>
                <div style={{ marginTop: 4, fontSize: 12, color: 'var(--td-text-color-placeholder)' }}>
                  业务模式显示为「{modeLabel({ mode: 'longHaul', longHaulReturnLoaded: f.returnLoaded })}」
                </div>
              </div>
            )}
          </div>

          <div className="ls-field-label" style={{ marginBottom: 8 }}>
            能源类型（决定能耗、车价、补贴与通行费减免的默认参数）
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
            {ENERGY_TYPES.map((t) => {
              const on = f.energyType === t;
              return (
                <div
                  key={t}
                  onClick={() => changeEnergyType(t)}
                  style={{
                    cursor: 'pointer',
                    padding: '10px 16px',
                    borderRadius: 12,
                    minWidth: 148,
                    border: `1.5px solid ${on ? energyColor(t) : 'var(--td-component-border)'}`,
                    background: on ? `color-mix(in srgb, ${energyColor(t)} 12%, transparent)` : 'transparent',
                    transition: 'all .15s',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5, color: on ? energyColor(t) : 'var(--td-text-color-primary)' }}>
                    <span className="ls-dot" style={{ background: energyColor(t) }} />
                    {energyLabel(t)}
                  </div>
                  <div className="ls-muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                    车价 {(VEHICLE_PRESETS[t].purchasePrice / 10000).toFixed(0)} 万 · 能耗{' '}
                    {ENERGY_PRESETS[t].consumptionPer100km}/100km
                  </div>
                </div>
              );
            })}
          </div>
          {f.energyType === 'hydrogen' && (
            <Tag theme="success" variant="light" style={{ marginBottom: 14 }}>
              氢能车可享购置补贴 20 万 + 部分路段通行费减免
            </Tag>
          )}

          <div className="ls-field-grid" style={{ marginTop: 12 }}>
            <NumField label="投入车辆数" value={f.vehicleCount} onChange={(v) => set('vehicleCount', v)} suffix="辆" min={1} />
            <NumField label="月作业天数" value={f.workDaysPerMonth} onChange={(v) => set('workDaysPerMonth', v)} suffix="天/月" min={1} max={31} />
          </div>
        </div>
      ) : (
        <div>
          <div className="ls-field-grid">
            <TextField label="起点" value={f.origin} onChange={(v) => set('origin', v)} placeholder="如：某钢铁基地（示例）" />
            <TextField label="终点" value={f.destination} onChange={(v) => set('destination', v)} placeholder="如：天津港" />
            <NumField
              label="单边运距"
              value={f.oneWayDistanceKm}
              onChange={(v) => set('oneWayDistanceKm', v)}
              suffix="公里"
              min={0}
              derived="创建后可在「路线规划」页自动获取实际里程"
            />
            <NumField
              label="往返1趟周期"
              value={f.roundTripDays}
              onChange={(v) => set('roundTripDays', v)}
              suffix="天/趟"
              min={0.1}
              step={0.5}
              decimalPlaces={1}
              derived={`月拉运趟次 ≈ ${num(f.workDaysPerMonth / Math.max(0.1, f.roundTripDays), 1)} 趟`}
            />
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="ls-group-name" style={{ fontSize: 13, marginBottom: 10, color: 'var(--td-brand-color)' }}>
              {isLong ? '去程（载货）' : '载货程'}
            </div>
            <div className="ls-field-grid">
              <CargoField label="货物类型" value={f.outCargo} onChange={(v) => set('outCargo', v)} />
              <NumField label="运输平均单价（中标价）" value={f.outPrice} onChange={(v) => set('outPrice', v)} suffix="元/吨" min={0} labelBold valueEmphasis />
              <NumField label="单趟运输量" value={f.outTons} onChange={(v) => set('outTons', v)} suffix="吨/趟" min={0} />
              <NumField label="单趟过路费" value={f.tollPerTrip} onChange={(v) => set('tollPerTrip', v)} suffix="元/趟" min={0} step={50} />
            </div>
          </div>

          {showInbound && (
            <div style={{ marginTop: 18 }}>
              <div className="ls-group-name" style={{ fontSize: 13, marginBottom: 10, color: 'var(--td-brand-color)' }}>
                返程（载货）
              </div>
              <div className="ls-field-grid">
                <CargoField label="货物类型" value={f.inCargo} onChange={(v) => set('inCargo', v)} />
                <NumField label="运输平均单价（中标价）" value={f.inPrice} onChange={(v) => set('inPrice', v)} suffix="元/吨" min={0} labelBold valueEmphasis />
                <NumField label="单趟运输量" value={f.inTons} onChange={(v) => set('inTons', v)} suffix="吨/趟" min={0} />
              </div>
            </div>
          )}

          <div style={{ marginTop: 18 }}>
            <div className="ls-group-name" style={{ fontSize: 13, marginBottom: 10, color: 'var(--td-text-color-secondary)' }}>
              人员与政策
            </div>
            <div className="ls-field-grid">
              <NumField label="驾驶员趟单价" value={f.driverPayPerTrip} onChange={(v) => set('driverPayPerTrip', v)}
                suffix="元/往返趟" min={0} step={50}
                tip="每往返一趟（去 + 回）的驾驶员报酬，与「月拉运趟次」同口径。若合同按每拉一程货结算，可在工作台把「单价口径」改为「每载货单程」。" />
              {f.energyType === 'hydrogen' && (
                <NumField
                  label="过路费减免"
                  value={f.tollExemption}
                  onChange={(v) => set('tollExemption', v)}
                  suffix="元/趟"
                  min={0}
                  step={50}
                  tip="氢能车凭 ETC 享受部分路段通行费减免"
                />
              )}
            </div>
          </div>

          <div className="ls-field" style={{ marginTop: 16 }}>
            <div className="ls-field-label">
              <span>备注（选填）</span>
            </div>
            <Textarea
              value={f.remark}
              onChange={(v) => set('remark', v as string)}
              placeholder="补能安排、政策依据、特殊约定等"
              autosize={{ minRows: 2, maxRows: 4 }}
            />
          </div>

          <div
            style={{
              marginTop: 16,
              padding: '10px 14px',
              borderRadius: 10,
              background: 'var(--td-bg-color-secondarycontainer)',
              fontSize: 12.5,
              color: 'var(--td-text-color-secondary)',
              lineHeight: 1.7,
            }}
          >
            💡 其余参数（车辆购置价、折旧年限、保养、轮胎、保险、管理费率等）将按
            <b style={{ color: 'var(--td-text-color-primary)' }}> {energyLabel(f.energyType)} </b>
            车型的行业默认值自动代入，创建后可在测算工作台逐项微调。
          </div>
        </div>
      )}
    </Dialog>

      {/* 业务模板选择 */}
      <Dialog
        header="选择业务模板"
        visible={templateOpen}
        onClose={() => setTemplateOpen(false)}
        width={760}
        footer={<Button theme="default" variant="outline" onClick={() => setTemplateOpen(false)}>取消</Button>}
      >
        <div className="ls-tpl-grid">
          {PRESET_SCENARIOS.map((t) => {
            const isPreset = t.id.startsWith('preset_');
            return (
              <div
                key={t.id}
                className="ls-tpl-card"
                onClick={() => {
                  setF(fromScenario(t));
                  setImportedTemplate(t.projectName);
                  setStep(1);
                  setTemplateOpen(false);
                }}
              >
                {isPreset && <div className="ls-tpl-badge">示例模板</div>}
                <div className="ls-tpl-name">{t.projectName}</div>
                <div className="ls-tpl-meta">
                  <EnergyTagMini type={t.energy.type} />
                  <span className="ls-muted">
                    {modeLabel(t)} ·{' '}
                    {num(t.oneWayDistanceKm, 0)}km · {t.outbound.cargoName}
                  </span>
                </div>
                {t.remark && <div className="ls-tpl-note">{t.remark}</div>}
                <div className="ls-tpl-use">点击套用此模板 →</div>
              </div>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}

function EnergyTagMini({ type }: { type: EnergyType }) {
  return (
    <span
      style={{
        fontSize: 11,
        padding: '1px 8px',
        borderRadius: 20,
        color: energyColor(type),
        border: `1px solid ${energyColor(type)}`,
        whiteSpace: 'nowrap',
      }}
    >
      {energyLabel(type)}
    </span>
  );
}

function CargoField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="ls-field">
      <div className="ls-field-label">
        <span>{label}</span>
      </div>
      <Input value={value} onChange={(v) => onChange(v as string)} placeholder="如：焦炭" />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
        {CARGO_TYPES.slice(0, 6).map((c) => (
          <span
            key={c}
            onClick={() => onChange(c)}
            style={{
              cursor: 'pointer',
              fontSize: 11.5,
              padding: '2px 8px',
              borderRadius: 20,
              border: '1px solid var(--td-component-border)',
              color: value === c ? 'var(--td-brand-color)' : 'var(--td-text-color-placeholder)',
              borderColor: value === c ? 'var(--td-brand-color)' : 'var(--td-component-border)',
            }}
          >
            {c}
          </span>
        ))}
      </div>
    </div>
  );
}
