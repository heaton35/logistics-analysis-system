/**
 * 物流运营分析系统 - 业务类型定义
 *
 * 计算口径覆盖四类典型场景：
 *  - 长途利润测算 / 长途天然气对比 / 短驳利润测算 / 电车短驳对比
 */

/** 能源类型 */
export type EnergyType = 'hydrogen' | 'lng' | 'diesel' | 'electric';

/** 业务模式：长途（去返均有货）/ 短驳（单向载货，返程空驶） */
export type BusinessMode = 'longHaul' | 'shuttle';

/** 单程（去程 / 返程）参数 */
export interface LegParams {
  /** 程别标识 */
  key: 'outbound' | 'inbound';
  /** 线路描述，如「A 钢厂-B 港」 */
  routeName: string;
  /** 货物类型，如「焦炭」 */
  cargoName: string;
  /** 运输平均单价（元/吨） */
  unitPrice: number;
  /** 单趟运输量（吨，标载） */
  loadTons: number;
}

/** 能源参数 */
export interface EnergyParams {
  type: EnergyType;
  /** 百公里能耗，单位随能源类型：kg / L / kWh */
  consumptionPer100km: number;
  /** 枪口能源单价，元/单位 */
  unitPrice: number;
}

/** 过路费参数 */
export interface TollParams {
  /** 六轴货车通行费费率，元/公里（国标测算基准 3.099） */
  ratePerKm: number;
  /** 是否使用费率自动测算单趟过路费；false 时使用手工填写值 */
  autoCalc: boolean;
  /** 手工填写的单趟过路费（元），autoCalc=false 时生效 */
  manualPerTrip: number;
  /** 单趟过路费减免金额（元），氢能车凭 ETC 政策减免 */
  exemptionPerTrip: number;
  /** 高速路比例（%，高速收费路段占单边总里程的比例），仅费率自动测算时生效，默认 50 */
  highwayRatio: number;
}

/** 车辆与人员成本参数 */
export interface VehicleCostParams {
  /** 车辆购置金额（元，含税裸价） */
  purchasePrice: number;
  /** 购置补贴金额（元），氢能车适用 */
  subsidy: number;
  /** 分摊年限（年），默认 5 */
  amortizeYears: number;
  /** 年化利率，默认 4.5% */
  annualRate: number;
  /** 残值率，默认 5% */
  residualRate: number;
  /** 折旧模式：depreciation=自购折旧，rent=月租金 */
  depreciationMode: 'depreciation' | 'rent';
  /** 月租金（元/月/辆），depreciationMode=rent 时生效 */
  monthlyRent: number;
  /** 挂车租金（元/月/辆） */
  trailerRent: number;
  /** 每 10 万公里保养费用（元） */
  maintenancePer100kKm: number;
  /** 轮胎总条数（牵引头10 + 挂车18） */
  tyreCount: number;
  /** 单条轮胎成本（元） */
  tyreUnitPrice: number;
  /** 单条轮胎极限里程（公里） */
  tyreLifeKm: number;
  /** 轮胎折损系数 */
  tyreFactor: number;
  /** 维修/救援/杂费（元/月/辆） */
  miscMonthly: number;
  /** 驾驶员计酬方式 */
  driverPayMode: 'perTrip' | 'monthly';
  /**
   * 趟计月结时的计价单位（仅 driverPayMode='perTrip' 有意义）：
   *  - 'roundTrip'（默认）：单价按「每往返一趟」计，与全系统「趟」的口径一致
   *    （月拉运趟次 = 月作业天数 ÷ 往返 1 趟周期），工资 = 单价 × 月趟次 × 车辆数；
   *  - 'loadedLeg'：单价按「每载货单程」计，工资 = 单价 × 月趟次 × 载货程数 × 车辆数
   *    （长途「往返载货」2 程；长途「单程载货」、短驳均为 1 程）。
   * 缺省视为 'roundTrip'。
   */
  driverPayUnit?: 'roundTrip' | 'loadedLeg';
  /** 驾驶员趟单价（元，单位由 driverPayUnit 决定，默认元/往返趟） */
  driverPayPerTrip: number;
  /** 驾驶员月固定工资（元/月/辆） */
  driverMonthlySalary: number;
  /** 年保险费（元/年/辆） */
  insuranceAnnual: number;
  /** 管理成本费率（占运费收入比例） */
  managementRate: number;
}

/** 一套完整的测算方案 */
export interface Scenario {
  id: string;
  /** 项目名称 */
  projectName: string;
  /** 业务模式 */
  mode: BusinessMode;
  /**
   * 长途模式下返程是否载货（仅 mode='longHaul' 有意义）：
   *  - true（默认）：往返都载货，去/返分别填写载货吨数与运价，合并计算往返收益；
   *  - false：单向载货，仅去程载货，返程空驶（空驶里程计入能耗与成本）。
   * 短驳（shuttle）恒为单向载货，忽略此字段。缺省视为 true。
   */
  longHaulReturnLoaded?: boolean;
  /** 投入车辆数（辆） */
  vehicleCount: number;
  /** 月作业天数（天） */
  workDaysPerMonth: number;
  /** 往返 1 趟周期（天） */
  roundTripDays: number;
  /** 单边运距（公里） */
  oneWayDistanceKm: number;
  /** 起点 / 终点（路线规划回填） */
  origin: string;
  destination: string;
  /** 去程 / 返程 */
  outbound: LegParams;
  inbound: LegParams;
  /**
   * @deprecated 自 v2.9.0 起废弃且不再参与测算。
   * 车辆必须返回起点，返程空驶里程客观存在，现已恒定计入
   * （月总里程 = 单边距离 × 2 × 月拉运趟次 × 车辆数）。
   * 字段保留仅为兼容已保存的历史业务数据，读取时忽略其值。
   */
  countEmptyReturn: boolean;
  /** 能源参数 */
  energy: EnergyParams;
  /** 过路费参数 */
  toll: TollParams;
  /** 车辆与人员成本 */
  cost: VehicleCostParams;
  /** 综合所得税税率 */
  taxRate: number;
  /** 备注 */
  remark?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** 单程测算结果 */
export interface LegResult {
  key: 'outbound' | 'inbound';
  routeName: string;
  cargoName: string;
  /** 吨公里单价（元/吨公里） */
  pricePerTonKm: number;
  /** 月承运总量（吨） */
  monthlyTons: number;
  /** 月里程（公里） */
  monthlyKm: number;
  /** 月结算运费（元） */
  monthlyRevenue: number;
  /** 单趟能源成本（元） */
  energyCostPerTrip: number;
  /** 月能源消耗量 */
  monthlyEnergyQty: number;
  /** 月能源总成本（元） */
  monthlyEnergyCost: number;
  /** 单趟过路费（元，减免前） */
  tollGrossPerTrip: number;
  /** 单趟过路费（元，减免后） */
  tollNetPerTrip: number;
  /** 月过路费（元） */
  monthlyToll: number;
}

/** 固定成本明细（车队口径，元/月） */
export interface FixedCostBreakdown {
  /** 车辆折旧或月租金 */
  depreciation: number;
  /** 挂车租金 */
  trailerRent: number;
  /** 车头保养费 */
  maintenance: number;
  /** 轮胎折旧 */
  tyre: number;
  /** 维修/救援/杂费 */
  misc: number;
  /** 驾驶员工资 */
  driver: number;
  /** 保险费 */
  insurance: number;
  /** 管理成本 */
  management: number;
  /** 合计 */
  total: number;
}

/** 盈亏平衡分析 */
export interface BreakEven {
  /** 保本运价系数（现价的倍数），<1 表示有安全垫 */
  priceFactor: number;
  /** 保本运价（去程等效元/吨） */
  breakEvenUnitPrice: number;
  /** 保本能源枪口价（元/单位） */
  breakEvenEnergyPrice: number;
  /** 保本月趟次 */
  breakEvenTrips: number;
  /** 当前月趟次 */
  currentTrips: number;
  /** 运价安全边际（%） */
  priceSafetyMargin: number;
  /** 能源价安全边际（%） */
  energySafetyMargin: number;
}

/** 完整测算结果 */
export interface CalcResult {
  scenario: Scenario;
  /** 月拉运趟次 */
  monthlyTrips: number;
  /** 载货程数（长途「往返载货」2；长途「单程载货」、短驳均为 1） */
  loadedLegCount: number;
  /** 驾驶员趟计月结的计价程数倍率（按往返趟计=1；按载货单程计=loadedLegCount） */
  driverPayLegs: number;
  /** 各程明细 */
  legs: LegResult[];
  /** 平均运单价（元/吨公里） */
  avgPricePerTonKm: number;
  /** 月承运总量（吨） */
  totalMonthlyTons: number;
  /** 月里程总量（公里，含空驶口径） */
  totalMonthlyKm: number;
  /** 计费里程（用于保养/轮胎折损） */
  wearKm: number;
  /** 月总收入（元） */
  totalRevenue: number;
  /** 月能源消耗量 */
  totalEnergyQty: number;
  /** 月能源总成本（元） */
  totalEnergyCost: number;
  /** 月过路费总额（元） */
  totalToll: number;
  /** 固定成本明细 */
  fixedCost: FixedCostBreakdown;
  /** 月总成本（元） */
  totalCost: number;
  /** 月毛利润（元） */
  grossProfit: number;
  /** 净利润（元） */
  netProfit: number;
  /** 单车月净利润（元/辆） */
  netProfitPerVehicle: number;
  /** 毛利率 */
  grossMargin: number;
  /** 净利率 */
  netMargin: number;
  /** 单公里成本（元/公里） */
  costPerKm: number;
  /** 单吨公里成本（元/吨公里） */
  costPerTonKm: number;
  /** 盈亏平衡 */
  breakEven: BreakEven;
}

/** 能源类型元信息 */
export interface EnergyMeta {
  type: EnergyType;
  label: string;
  /** 计量单位：kg / L / kWh */
  unit: string;
  /** 能耗单位描述 */
  consumptionUnit: string;
  /** 主题色 */
  color: string;
  /** 是否可享受过路费减免 */
  tollExemptEligible: boolean;
}
