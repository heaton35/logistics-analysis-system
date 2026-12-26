/**
 * 测算工作台 —— 参数引导录入 + 实时结果联动
 * 对应需求 2/3/4/5/6/8/10
 */
import { useMemo, useState } from 'react';
import {
  Button,
  Select,
  Radio,
  Switch,
  Tag,
  MessagePlugin,
  Tooltip,
  Dialog,
  Input,
} from 'tdesign-react';
import {
  DownloadIcon,
  SaveIcon,
  RefreshIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from 'tdesign-icons-react';
import { FileText, Fuel, Waypoints, Truck, Users } from 'lucide-react';
import { useScenario } from '../store/ScenarioContext';
import { Card, GroupHead, EnergyTag, energyColor, energyLabel } from '../components/ui/Primitives';
import { NumField, TextField } from '../components/ui/NumField';
import { ResultPanel } from '../components/ResultPanel';
import { api } from '../api/logistics';
import type { EnergyType, BusinessMode } from '../core/types';
import { num as fmtNum } from '../utils/format';
import { cargoDirectionLabel } from '../utils/modeLabel';

const ENERGY_TYPES: EnergyType[] = ['hydrogen', 'lng', 'diesel', 'electric'];

export function WorkbenchPage() {
  const {
    scenario: s,
    result: r,
    meta,
    update,
    patch,
    changeEnergy,
    reset,
    presets,
    replace,
    saveBusiness,
  } = useScenario();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');

  const eMeta = meta?.energyMeta[s.energy.type];
  const isLong = s.mode === 'longHaul';

  const toggle = (k: string) => setCollapsed((p) => ({ ...p, [k]: !p[k] }));

  const derived = useMemo(() => {
    const trips = r.monthlyTrips;
    return {
      trips,
      outTonKm: r.legs[0]?.pricePerTonKm ?? 0,
      inTonKm: r.legs[1]?.pricePerTonKm ?? 0,
      monthlyTons: r.totalMonthlyTons,
      monthlyRevenue: r.totalRevenue,
      energyPerTrip: r.legs[0]?.energyCostPerTrip ?? 0,
      tollNet: r.legs[0]?.tollNetPerTrip ?? 0,
      depreciation: r.fixedCost.depreciation / Math.max(1, s.vehicleCount),
    };
  }, [r, s.vehicleCount]);

  const onExport = async () => {
    try {
      await api.exportXlsx([s], `${s.projectName}_测算_${new Date().toISOString().slice(0, 10)}.xlsx`);
      MessagePlugin.success('已导出 Excel（含计算公式）');
    } catch (e: any) {
      MessagePlugin.error('导出失败：' + e.message);
    }
  };

  const onSave = () => {
    setSaveName(s.projectName || '');
    setSaveOpen(true);
  };

  const confirmSave = () => {
    const name = (saveName || '').trim() || s.projectName || '未命名业务';
    try {
      saveBusiness(name);
      MessagePlugin.success(`已保存业务「${name}」到业务库`);
      setSaveOpen(false);
    } catch (e: any) {
      MessagePlugin.error('保存失败：' + (e?.message || e));
    }
  };

  return (
    <div className="ls-wb-grid">
      {/* ═══ 左：参数录入 ═══ */}
      <div>
        {/* 顶部操作条 */}
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div className="ls-field-label" style={{ marginBottom: 4 }}>项目名称</div>
              <input
                value={s.projectName}
                onChange={(e) => patch({ projectName: e.target.value })}
                style={{
                  width: '100%', height: 38, padding: '0 12px', borderRadius: 8, fontSize: 15, fontWeight: 600,
                  border: '1px solid var(--td-component-border)', background: 'var(--td-bg-color-container)',
                  color: 'var(--td-text-color-primary)', outline: 'none',
                }}
              />
            </div>
            <div>
              <div className="ls-field-label" style={{ marginBottom: 4 }}>载入示例</div>
              <Select
                placeholder="选择内置场景"
                style={{ width: 210 }}
                onChange={(v) => {
                  const p = presets.find((x) => x.id === v);
                  if (p) { replace({ ...p, id: `sc_${Date.now()}` }); MessagePlugin.success('已载入：' + p.projectName); }
                }}
              >
                {presets.map((p) => (
                  <Select.Option key={p.id} value={p.id} label={p.projectName} />
                ))}
              </Select>
            </div>
          </div>
        </Card>

        {/* 1. 业务基础参数 */}
        <Card title="① 业务基础参数" icon={<FileText size={16} />} style={{ marginBottom: 16 }}
          extra={<GroupExtra open={!collapsed.base} onToggle={() => toggle('base')} />}>
          {!collapsed.base && (
            <>
              <div style={{ display: 'flex', gap: 20, marginBottom: 14, flexWrap: 'wrap' }}>
                <div>
                  <div className="ls-field-label" style={{ marginBottom: 6 }}>业务模式</div>
                  <Radio.Group
                    variant="default-filled"
                    value={s.mode}
                    onChange={(v) => {
                      const mode = v as BusinessMode;
                      if (mode === 'longHaul') {
                        // 切回长途：默认恢复“往返都载货”，清空短驳专属开关避免口径残留
                        patch({ mode, longHaulReturnLoaded: s.longHaulReturnLoaded !== false, countEmptyReturn: false });
                      } else {
                        // 切到短驳：返程空驶里程恒计入（车必须开回），长途专属开关对其无意义
                        patch({ mode, countEmptyReturn: true });
                      }
                    }}
                  >
                    <Radio.Button value="longHaul">长途（{cargoDirectionLabel({ mode: 'longHaul', longHaulReturnLoaded: s.longHaulReturnLoaded })}）</Radio.Button>
                    <Radio.Button value="shuttle">短驳（单程载货）</Radio.Button>
                  </Radio.Group>
                </div>
                {isLong ? (
                  <div>
                    <div className="ls-field-label" style={{ marginBottom: 6 }}>返程是否载货</div>
                    <Switch
                      value={s.longHaulReturnLoaded !== false}
                      onChange={(v) => update('longHaulReturnLoaded', v)}
                      label={['往返都载货', '仅去程载货']}
                    />
                  </div>
                ) : (
                  <div>
                    <div className="ls-field-label" style={{ marginBottom: 6 }}>返程空驶里程</div>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        height: 32,
                        padding: '0 10px',
                        borderRadius: 6,
                        fontSize: 12,
                        color: 'var(--td-text-color-secondary)',
                        background: 'var(--td-bg-color-component)',
                        border: '1px solid var(--td-component-border)',
                      }}
                    >
                      已计入（车辆必须返回，月总里程 = 单边 × 2 × 趟次）
                    </div>
                  </div>
                )}
              </div>
              <div className="ls-field-grid">
                <NumField label="投入车辆数" value={s.vehicleCount} onChange={(v) => update('vehicleCount', v)} suffix="辆" min={1} />
                <NumField label="月作业天数" value={s.workDaysPerMonth} onChange={(v) => update('workDaysPerMonth', v)} suffix="天/月" min={1} max={31} />
                <NumField label="往返1趟周期" value={s.roundTripDays} onChange={(v) => update('roundTripDays', v)} suffix="天/趟" min={0.1} step={0.5} decimalPlaces={1}
                  derived={`月拉运趟次 ≈ ${fmtNum(derived.trips, 1)} 趟`} tip="月拉运趟次 = 月作业天数 ÷ 往返周期" />
                <NumField label="单边运距" value={s.oneWayDistanceKm} onChange={(v) => update('oneWayDistanceKm', v)} suffix="公里" min={0}
                  derived="可在「路线规划」页自动获取" tip="起点到终点的单程里程" />
              </div>

              {/* 去程 */}
              <div style={{ marginTop: 16 }}>
                <div className="ls-group-name" style={{ fontSize: 13, marginBottom: 10, color: 'var(--td-brand-color)' }}>
                  {isLong ? '去程（载货）' : '载货程'}
                </div>
                <div className="ls-field-grid">
                  <TextField label="线路" value={s.outbound.routeName} onChange={(v) => update('outbound.routeName', v)} placeholder="A 钢厂-B 港" />
                  <CargoSelect label="货物类型" value={s.outbound.cargoName} onChange={(v) => update('outbound.cargoName', v)} options={meta?.cargoTypes ?? []} />
                  <NumField label="运输平均单价（中标价）" value={s.outbound.unitPrice} onChange={(v) => update('outbound.unitPrice', v)} suffix="元/吨" min={0}
                    labelBold valueEmphasis
                    derived={`吨公里价 ≈ ${derived.outTonKm.toFixed(3)} 元`} />
                  <NumField label="单趟运输量" value={s.outbound.loadTons} onChange={(v) => update('outbound.loadTons', v)} suffix="吨/趟" min={0} />
                </div>
              </div>

              {/* 返程（仅往返载货时录入） */}
              {isLong && s.longHaulReturnLoaded !== false && (
                <div style={{ marginTop: 16 }}>
                  <div className="ls-group-name" style={{ fontSize: 13, marginBottom: 10, color: 'var(--td-brand-color)' }}>返程（载货）</div>
                  <div className="ls-field-grid">
                    <TextField label="线路" value={s.inbound.routeName} onChange={(v) => update('inbound.routeName', v)} placeholder="B 港-A 钢厂" />
                    <CargoSelect label="货物类型" value={s.inbound.cargoName} onChange={(v) => update('inbound.cargoName', v)} options={meta?.cargoTypes ?? []} />
                    <NumField label="运输平均单价（中标价）" value={s.inbound.unitPrice} onChange={(v) => update('inbound.unitPrice', v)} suffix="元/吨" min={0}
                      labelBold valueEmphasis
                      derived={`吨公里价 ≈ ${derived.inTonKm.toFixed(3)} 元`} />
                    <NumField label="单趟运输量" value={s.inbound.loadTons} onChange={(v) => update('inbound.loadTons', v)} suffix="吨/趟" min={0} />
                  </div>
                </div>
              )}
            </>
          )}
        </Card>

        {/* 2. 能源成本 */}
        <Card title="② 能源成本测算" icon={<Fuel size={16} />} style={{ marginBottom: 16 }}
          extra={<GroupExtra open={!collapsed.energy} onToggle={() => toggle('energy')} />}>
          {!collapsed.energy && (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                {ENERGY_TYPES.map((t) => (
                  <div
                    key={t}
                    onClick={() => changeEnergy(t)}
                    style={{
                      cursor: 'pointer', padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 600,
                      border: `1.5px solid ${s.energy.type === t ? energyColor(t) : 'var(--td-component-border)'}`,
                      background: s.energy.type === t ? `color-mix(in srgb, ${energyColor(t)} 12%, transparent)` : 'transparent',
                      color: s.energy.type === t ? energyColor(t) : 'var(--td-text-color-secondary)',
                      display: 'flex', alignItems: 'center', gap: 7, transition: 'all .15s',
                    }}
                  >
                    <span className="ls-dot" style={{ background: energyColor(t) }} />
                    {energyLabel(t)}
                  </div>
                ))}
              </div>
              <div className="ls-field-grid">
                <NumField label={`百公里能耗`} value={s.energy.consumptionPer100km} onChange={(v) => update('energy.consumptionPer100km', v)}
                  suffix={`${eMeta?.unit ?? ''}/100km`} min={0} step={0.5} decimalPlaces={1} />
                <NumField label="能源枪口价" value={s.energy.unitPrice} onChange={(v) => update('energy.unitPrice', v)}
                  suffix={`元/${eMeta?.unit ?? ''}`} min={0} step={0.1} decimalPlaces={2}
                  derived={`单趟能源成本 ≈ ${fmtNum(derived.energyPerTrip, 0)} 元`} />
              </div>
            </>
          )}
        </Card>

        {/* 3. 过路费 */}
        <Card title="③ 过路费" icon={<Waypoints size={16} />} style={{ marginBottom: 16 }}
          extra={<GroupExtra open={!collapsed.toll} onToggle={() => toggle('toll')} />}>
          {!collapsed.toll && (
            <>
              <div style={{ display: 'flex', gap: 20, marginBottom: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <div className="ls-field-label" style={{ marginBottom: 6 }}>计费方式</div>
                  <Radio.Group variant="default-filled" value={s.toll.autoCalc ? 'auto' : 'manual'}
                    onChange={(v) => update('toll.autoCalc', v === 'auto')}>
                    <Radio.Button value="auto">费率自动测算</Radio.Button>
                    <Radio.Button value="manual">手工填写</Radio.Button>
                  </Radio.Group>
                </div>
              </div>
              <div className="ls-field-grid">
                {s.toll.autoCalc ? (
                  <>
                    <NumField label="六轴货车费率" value={s.toll.ratePerKm} onChange={(v) => update('toll.ratePerKm', v)}
                      suffix="元/公里" min={0} step={0.001} decimalPlaces={3}
                      derived={`单程过路费 ≈ ${fmtNum(s.oneWayDistanceKm * s.toll.ratePerKm * (s.toll.highwayRatio ?? 50) / 100, 0)} 元`}
                      tip="国标六轴货车通行费测算基准 3.099 元/公里。按单程计，月合计已含返程" />
                    <NumField label="高速路比例" value={s.toll.highwayRatio ?? 50} onChange={(v) => update('toll.highwayRatio', v)}
                      suffix="%" min={0} max={100} step={1} decimalPlaces={0}
                      derived={`高速收费路段 ${fmtNum(s.toll.highwayRatio ?? 50, 0)}%`}
                      tip="高速（收费）路段占单边总里程的比例，其余按国道等免费/低费路段估算。单程过路费 = 单边里程 × 费率 × 高速路比例" />
                  </>
                ) : (
                  <NumField label="单程过路费" value={s.toll.manualPerTrip} onChange={(v) => update('toll.manualPerTrip', v)} suffix="元/单程" min={0}
                    tip="填单程（去程）金额即可，返程过路费由系统按往返自动计入" />
                )}
                {eMeta?.tollExemptEligible ? (
                  <NumField label="过路费减免" value={s.toll.exemptionPerTrip} onChange={(v) => update('toll.exemptionPerTrip', v)}
                    suffix="元/单程" min={0} derived={`减免后单程净过路费 ${fmtNum(derived.tollNet, 0)} 元`}
                    tip="氢能车凭政策享受过路费减免（按单程计）" />
                ) : (
                  <div className="ls-field">
                    <div className="ls-field-label"><span>过路费减免</span></div>
                    <div style={{ height: 36, display: 'flex', alignItems: 'center', color: 'var(--td-text-color-placeholder)', fontSize: 13 }}>
                      当前能源类型不适用减免政策
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </Card>

        {/* 4. 车辆折旧 */}
        <Card title="④ 车辆折旧与租金" icon={<Truck size={16} />} style={{ marginBottom: 16 }}
          extra={<GroupExtra open={!collapsed.vehicle} onToggle={() => toggle('vehicle')} />}>
          {!collapsed.vehicle && (
            <>
              <div style={{ marginBottom: 14 }}>
                <div className="ls-field-label" style={{ marginBottom: 6 }}>折旧模式</div>
                <Radio.Group variant="default-filled" value={s.cost.depreciationMode}
                  onChange={(v) => update('cost.depreciationMode', v)}>
                  <Radio.Button value="depreciation">自购折旧</Radio.Button>
                  <Radio.Button value="rent">整车月租</Radio.Button>
                </Radio.Group>
              </div>
              {s.cost.depreciationMode === 'depreciation' ? (
                <div className="ls-field-grid">
                  <NumField label="车辆购置金额" value={s.cost.purchasePrice} onChange={(v) => update('cost.purchasePrice', v)} suffix="元" min={0} step={10000} />
                  {eMeta?.subsidyEligible && (
                    <NumField label="购置补贴金额" value={s.cost.subsidy} onChange={(v) => update('cost.subsidy', v)} suffix="元" min={0} step={10000}
                      tip="氢能车适用国家/地方购置补贴" />
                  )}
                  <NumField label="分摊年限" value={s.cost.amortizeYears} onChange={(v) => update('cost.amortizeYears', v)} suffix="年" min={1} max={15}
                    derived={`月折旧 ≈ ${fmtNum(derived.depreciation, 0)} 元/辆`} />
                  <NumField label="挂车租金" value={s.cost.trailerRent} onChange={(v) => update('cost.trailerRent', v)} suffix="元/月/辆" min={0} step={100} />
                </div>
              ) : (
                <div className="ls-field-grid">
                  <NumField label="整车月租金" value={s.cost.monthlyRent} onChange={(v) => update('cost.monthlyRent', v)} suffix="元/月/辆" min={0} step={500} />
                  <NumField label="挂车租金" value={s.cost.trailerRent} onChange={(v) => update('cost.trailerRent', v)} suffix="元/月/辆" min={0} step={100} />
                </div>
              )}
            </>
          )}
        </Card>

        {/* 5. 其他运营成本 */}
        <Card title="⑤ 其他运营成本与人员" icon={<Users size={16} />} style={{ marginBottom: 16 }}
          extra={<GroupExtra open={!collapsed.other} onToggle={() => toggle('other')} />}>
          {!collapsed.other && (
            <>
              <div style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 20 }}>
                <div>
                  <div className="ls-field-label" style={{ marginBottom: 6 }}>驾驶员计酬</div>
                  <Radio.Group variant="default-filled" value={s.cost.driverPayMode}
                    onChange={(v) => update('cost.driverPayMode', v)}>
                    <Radio.Button value="perTrip">按趟计酬</Radio.Button>
                    <Radio.Button value="monthly">固定月薪</Radio.Button>
                  </Radio.Group>
                </div>
                {s.cost.driverPayMode === 'perTrip' && (
                  <div>
                    <Tooltip content="「每往返趟」与「月拉运趟次」同口径：一趟 = 去 + 回。若合同按每拉一程货结算，选「每载货单程」。">
                      <div className="ls-field-label" style={{ marginBottom: 6, textDecoration: 'underline dotted', cursor: 'help' }}>
                        单价口径
                      </div>
                    </Tooltip>
                    <Radio.Group variant="default-filled" value={s.cost.driverPayUnit ?? 'roundTrip'}
                      onChange={(v) => update('cost.driverPayUnit', v)}>
                      <Radio.Button value="roundTrip">每往返趟</Radio.Button>
                      <Radio.Button value="loadedLeg">每载货单程</Radio.Button>
                    </Radio.Group>
                  </div>
                )}
              </div>
              <div className="ls-field-grid">
                {s.cost.driverPayMode === 'perTrip' ? (
                  <NumField label={s.cost.driverPayUnit === 'loadedLeg' ? '驾驶员单程单价' : '驾驶员趟单价'}
                    value={s.cost.driverPayPerTrip} onChange={(v) => update('cost.driverPayPerTrip', v)}
                    suffix={s.cost.driverPayUnit === 'loadedLeg' ? '元/载货单程' : '元/往返趟'} min={0} step={50}
                    tip={s.cost.driverPayUnit === 'loadedLeg'
                      ? `每拉一程货的单价，本方案每趟载货 ${r.driverPayLegs} 程`
                      : '每往返一趟（去 + 回）的单价，与「月拉运趟次」同口径'}
                    derived={`月工资 ≈ ${fmtNum(r.fixedCost.driver / Math.max(1, s.vehicleCount), 0)} 元/辆　=　${fmtNum(s.cost.driverPayPerTrip, 0)} × ${fmtNum(r.monthlyTrips, 1)} 趟${r.driverPayLegs > 1 ? ` × ${r.driverPayLegs} 程` : ''}`} />
                ) : (
                  <NumField label="驾驶员月薪" value={s.cost.driverMonthlySalary} onChange={(v) => update('cost.driverMonthlySalary', v)} suffix="元/月/辆" min={0} step={500} />
                )}
                <NumField label="每10万公里保养费" value={s.cost.maintenancePer100kKm} onChange={(v) => update('cost.maintenancePer100kKm', v)} suffix="元" min={0} step={1000} />
                <NumField label="年保险费" value={s.cost.insuranceAnnual} onChange={(v) => update('cost.insuranceAnnual', v)} suffix="元/年/辆" min={0} step={1000} />
                <NumField label="维修/救援/杂费" value={s.cost.miscMonthly} onChange={(v) => update('cost.miscMonthly', v)} suffix="元/月/辆" min={0} step={100} />
                <NumField label="管理费率" value={s.cost.managementRate * 100} onChange={(v) => update('cost.managementRate', v / 100)} suffix="%" min={0} max={100} step={0.5} decimalPlaces={1} />
                <NumField label="综合所得税率" value={s.taxRate * 100} onChange={(v) => update('taxRate', v / 100)} suffix="%" min={0} max={100} step={1} decimalPlaces={0} />
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="ls-group-name" style={{ fontSize: 13, marginBottom: 10, color: 'var(--td-text-color-secondary)' }}>轮胎损耗参数</div>
                <div className="ls-field-grid">
                  <NumField label="轮胎总条数" value={s.cost.tyreCount} onChange={(v) => update('cost.tyreCount', v)} suffix="条" min={0} />
                  <NumField label="单条轮胎成本" value={s.cost.tyreUnitPrice} onChange={(v) => update('cost.tyreUnitPrice', v)} suffix="元/条" min={0} step={100} />
                  <NumField label="轮胎极限里程" value={s.cost.tyreLifeKm} onChange={(v) => update('cost.tyreLifeKm', v)} suffix="公里" min={1} step={10000} />
                  <NumField label="轮胎折损系数" value={s.cost.tyreFactor} onChange={(v) => update('cost.tyreFactor', v)} min={0} max={2} step={0.1} decimalPlaces={2} />
                </div>
              </div>
            </>
          )}
        </Card>

        <div style={{ display: 'flex', gap: 12 }}>
          <Button theme="default" variant="outline" icon={<RefreshIcon />} onClick={reset}>重置为默认</Button>
        </div>
      </div>

      {/* ═══ 右：实时结果（吸顶）═══ */}
      <div style={{ position: 'sticky', top: 0 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <Button theme="primary" icon={<DownloadIcon />} onClick={onExport} style={{ flex: 1 }}>导出 Excel</Button>
          <Button theme="default" variant="outline" icon={<SaveIcon />} onClick={onSave}>保存业务</Button>
        </div>
        <Dialog
          header="保存业务到业务库"
          visible={saveOpen}
          onClose={() => setSaveOpen(false)}
          onConfirm={confirmSave}
        >
          <div className="ls-field-label" style={{ marginBottom: 6 }}>业务名称</div>
          <Input value={saveName} onChange={(v) => setSaveName(v as string)} placeholder="如：乌海-天津港 焦炭长途" maxlength={40} />
          <div className="ls-muted" style={{ fontSize: 12, marginTop: 8 }}>
            同名业务将被覆盖更新；保存后可到「业务库」页查看、对比或载入继续编辑。
          </div>
        </Dialog>
        <ResultPanel result={r} energyType={s.energy.type} scenario={s} />
      </div>
    </div>
  );
}

function GroupExtra({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Button variant="text" shape="square" size="small" onClick={onToggle}>
      {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
    </Button>
  );
}

function CargoSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <div className="ls-field">
      <div className="ls-field-label"><span>{label}</span></div>
      <Select value={value} onChange={(v) => onChange(String(v))} filterable creatable style={{ width: '100%' }}>
        {options.map((o) => <Select.Option key={o} value={o} label={o} />)}
      </Select>
    </div>
  );
}
