/**
 * 校验业务模式显示名（单一数据源 utils/modeLabel）
 * 运行：npx tsx scripts/verify_mode_label.ts
 */
import { modeLabel, modeBaseLabel, cargoDirectionLabel, modeLabelDot } from '../src/utils/modeLabel';
import { createDefaultScenario } from '../src/core/model';
import { PRESET_SCENARIOS } from '../src/core/presets';
import type { Scenario } from '../src/core/types';

let pass = 0;
let fail = 0;
function eq(name: string, actual: string, expect: string) {
  const ok = actual === expect;
  ok ? pass++ : fail++;
  console.log(`${ok ? '✅' : '❌'} ${name.padEnd(42)} 得到「${actual}」${ok ? '' : `　期望「${expect}」`}`);
}

console.log('\n──── 1. 用户明确要求的两条命名规则 ────');
const longRT = { ...createDefaultScenario({ mode: 'longHaul' }), longHaulReturnLoaded: true } as Scenario;
const longOW = { ...createDefaultScenario({ mode: 'longHaul' }), longHaulReturnLoaded: false } as Scenario;
eq('长途 + 往返都载货', modeLabel(longRT), '长途（往返载货）');
eq('长途 + 仅去程载货', modeLabel(longOW), '长途（单程载货）');

console.log('\n──── 2. 短驳与其保持同一命名格式 ────');
const shuttle = createDefaultScenario({ mode: 'shuttle' }) as Scenario;
eq('短驳（恒为去程载货、返程空驶）', modeLabel(shuttle), '短驳（单程载货）');

console.log('\n──── 3. 历史数据兼容（缺少 longHaulReturnLoaded 字段）────');
const legacy = { mode: 'longHaul' } as Scenario;
eq('长途 + 字段缺省 → 视为往返载货', modeLabel(legacy), '长途（往返载货）');
const legacyUndef = { mode: 'longHaul', longHaulReturnLoaded: undefined } as unknown as Scenario;
eq('长途 + 显式 undefined', modeLabel(legacyUndef), '长途（往返载货）');
// 短驳历史数据即使误存了 longHaulReturnLoaded=true 也不应被影响
const shuttleDirty = { mode: 'shuttle', longHaulReturnLoaded: true } as Scenario;
eq('短驳 + 残留长途开关 → 仍为单程载货', modeLabel(shuttleDirty), '短驳（单程载货）');

console.log('\n──── 4. 辅助函数 ────');
eq('modeBaseLabel(longHaul)', modeBaseLabel('longHaul'), '长途');
eq('modeBaseLabel(shuttle)', modeBaseLabel('shuttle'), '短驳');
eq('cargoDirectionLabel(长途往返)', cargoDirectionLabel(longRT), '往返载货');
eq('cargoDirectionLabel(长途单程)', cargoDirectionLabel(longOW), '单程载货');
eq('cargoDirectionLabel(短驳)', cargoDirectionLabel(shuttle), '单程载货');
eq('modeLabelDot(长途单程)', modeLabelDot(longOW), '长途 · 单程载货');

console.log('\n──── 5. 命名与引擎载货程数口径自洽 ────');
// 「单程载货」必须对应 loadedLegCount=1，「往返载货」对应 2 —— 否则命名会误导用户
import('../src/core/model').then(({ calculate }) => {
  const cases: [string, Scenario][] = [
    ['长途（往返载货）', longRT],
    ['长途（单程载货）', longOW],
    ['短驳（单程载货）', shuttle],
  ];
  for (const [name, sc] of cases) {
    const r = calculate(sc);
    const expectLegs = cargoDirectionLabel(sc) === '往返载货' ? 2 : 1;
    const ok = r.loadedLegCount === expectLegs;
    ok ? pass++ : fail++;
    console.log(
      `${ok ? '✅' : '❌'} ${(name + ' → loadedLegCount').padEnd(42)} 得到 ${r.loadedLegCount}${ok ? '' : `　期望 ${expectLegs}`}`
    );
  }

  console.log('\n──── 6. 内置模板命名 ────');
  for (const p of PRESET_SCENARIOS) {
    const label = modeLabel(p as Scenario);
    const valid = ['长途（往返载货）', '长途（单程载货）', '短驳（单程载货）'].includes(label);
    valid ? pass++ : fail++;
    console.log(`${valid ? '✅' : '❌'} ${String(p.projectName).slice(0, 26).padEnd(28)} → ${label}`);
  }

  console.log(`\n${'═'.repeat(56)}`);
  console.log(fail === 0 ? `✅ 全部通过（${pass} 项）` : `❌ ${fail} 项失败 / 共 ${pass + fail} 项`);
  if (fail) process.exit(1);
});
