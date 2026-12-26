import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * 播放页「更多设置」弹层的入场编排断言（2026-12-26 会话）：
 * 1. 分批挂载仍然存在——一次 commit 挂二十多行会让首帧掉 78% 帧，
 *    这条断言防止后续有人把 SheetBatch 拆掉退回一次性渲染。
 * 2. 骨架占位必须"卡片常亮 + 内部呼吸"：第一版把整块 opacity 压到 0.55，
 *    浅色主题下和白色卡片糊成一片，录屏里看起来就是一片空白。
 * 3. 卡片高度钉在 92%：分批挂载时卡片不会一边上滑一边长高。
 * 4. 收拢影 + ScrollView 显式底色：面板切矮时露出的区域不能一帧翻成遮罩色，
 *    安卓深色主题下那一下就是用户说的"黑底闪烁"。
 */

const entrance = readFileSync(new URL('../src/ui/sheet-entrance.tsx', import.meta.url), 'utf8');
const panel = readFileSync(
  new URL('../src/ui/player/PlayerMainSettingsPanel.tsx', import.meta.url),
  'utf8'
);
const player = readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');
const playerStyles = readFileSync(new URL('../src/ui/playerStyles.ts', import.meta.url), 'utf8');
const sheet = readFileSync(
  new URL('../src/ui/player/PlayerMoreSettingsSheet.tsx', import.meta.url),
  'utf8'
);
// 弹层主体 2026-12 从 player.tsx 拆到 PlayerMoreSettingsSheet.tsx，断言两边一起看。
const playerSheet = player + "\n" + sheet;
const playerSrc = player;

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('分批挂载：SheetBatch 到点才挂载，未到点渲染同形状骨架', () => {
  assert.ok(
    /const \[mounted, setMounted\] = useState\(delayMs <= 0 \|\| instant\);/.test(entrance),
    'delayMs=0 的批次必须和卡片同一帧挂载'
  );
  assert.ok(
    /setTimeout\(\(\) => setMounted\(true\), delayMs\)/.test(entrance),
    '后续批次必须由定时器到点挂载'
  );
  assert.ok(
    /if \(!mounted\) return <SheetGroupGhost rows=\{rows\} \/>;/.test(entrance),
    '未挂载的批次必须用骨架占位，不能留空'
  );
});

check('入场动效：220ms ease-out + 40ms 错峰 + 12px 上浮 + native driver', () => {
  assert.ok(/const STAGGER_MS = 40;/.test(entrance), '错峰应为 40ms');
  assert.ok(/const SECTION_MS = 220;/.test(entrance), '单段入场应为 220ms');
  assert.ok(
    /easing: MOTION\.easing\.entrance,/.test(entrance),
    '入场必须用统一缓动 token，不允许 linear'
  );
  assert.ok(
    /duration: SECTION_MS,[\s\S]{0,120}?useNativeDriver: true/.test(entrance),
    '入场动画必须走 native driver'
  );
  assert.ok(
    /Math\.min\(index, MAX_STAGGER_STEPS\) \* STAGGER_MS/.test(entrance),
    '错峰档位必须封顶，最慢一组不能超 500ms 预算'
  );
  assert.ok(
    /translateY: progress\.interpolate\(/.test(entrance),
    '必须有位移，不能只淡入'
  );
  assert.ok(/const RISE = MOTION\.distance\.sectionRise;/.test(entrance), '位移复用 12px 分区手感');
});

check('入场不得整块调透明度（真机"黑底闪烁"的根因）', () => {
  // 卡片是不透明的：整块 opacity 从 0 拉起时，这块区域在入场期间等于没有内容，
  // 露出的是卡片底色/页面底色，深色主题下读起来就是"先黑一下再亮起来"。
  assert.ok(
    !/opacity: progress,/.test(entrance),
    'SheetEntranceItem 不得再整块淡入，只能位移'
  );
  const settingsEntrance = readFileSync(
    new URL('../src/ui/settings-entrance.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    !/opacity: progress,/.test(settingsEntrance),
    '设置页分区同样只能位移入场'
  );
  assert.ok(
    /const SECTION_RISE = 18;/.test(settingsEntrance),
    '设置页分区位移要够 18px，纯位移才读得出来'
  );
  const shell = readFileSync(new URL('../src/ui/settings-shell.tsx', import.meta.url), 'utf8');
  // 每一层自带不透明底色，且层与层之间只靠堆叠顺序 + 位移，透明度不参与切换。
  assert.ok(/background=\{base\}/.test(shell), '每一层设置页必须自带不透明底色');
  assert.ok(/backgroundColor: background,/.test(shell), '层内的 View 必须把底色画出来');
  assert.ok(
    !/styles\.host,\s*\{ backgroundColor: base,/.test(shell),
    '最外层容器不能铺底色：它会盖住旧页面，淡入时整屏沉黑'
  );
  assert.ok(
    /transform: \[\{ translateX: x \}\]/.test(shell),
    '页面切换只能靠横向位移'
  );
  assert.ok(
    !/opacity:\s*(progress|shown \? progress)/.test(shell) && !/progress\.interpolate/.test(shell),
    '页面层不得再动透明度：半透明那几帧会把两张页面叠在一起，读起来是一层黑阴影'
  );
  assert.ok(
    /if \(depth >= 0 && depth === stack\.length - 1\) mode = 'active';/.test(shell),
    '栈顶页才是 active，横向推到位'
  );
  assert.ok(
    /else if \(exiting\.includes\(key\)\) mode = 'exit';/.test(shell),
    '要退出的页才允许推出右侧'
  );
  assert.ok(
    /else mode = 'parked';/.test(shell),
    '预热挂载过但没打开的页必须停在屏幕右侧外，不能留在原位漏出来'
  );
  assert.ok(/zIndex/.test(shell), '层的前后关系要显式给 zIndex，不能靠挂载顺序');
  assert.ok(
    !/display: shown \? 'flex' : 'none'/.test(shell),
    '不能再用 display 翻显隐：翻的那一帧整棵子树还没绘制，会先画一层黑'
  );
});

check('骨架占位：卡片常亮 + 内部呼吸（回归防护）', () => {
  assert.ok(
    /<View\s+pointerEvents="none"\s+style=\{\[styles\.sheetGroup, \{ backgroundColor: theme\.colors\.surfaceAlt \}\]\}/.test(
      entrance
    ),
    '骨架容器必须是 surfaceAlt 常亮卡片'
  );
  assert.ok(
    !/styles\.sheetGroup,[\s\S]{0,120}?opacity: pulse/.test(entrance),
    '不得再把整块骨架一起调透明度：浅色主题下会和卡片糊成一片'
  );
  assert.ok(
    /backgroundColor: theme\.colors\.borderStrong, opacity: pulse/.test(entrance),
    '呼吸应落在图标与短条上，且用 borderStrong 保证可见'
  );
});

check('面板分批：竖屏 7 批（0/32/96）、横屏 4 批（0/32），总量覆盖 23 行', () => {
  assert.ok(
    /import \{ SheetBatch, SheetEntranceProvider \} from '\.\.\/sheet-entrance';/.test(panel),
    '面板必须使用分批挂载组件'
  );
  const waves = (panel.match(/<SheetBatch delayMs=\{(\d+)\} rows=\{(\d+)\}>/g) || []).map((raw) => {
    const [, delay, rows] = raw.match(/delayMs=\{(\d+)\} rows=\{(\d+)\}/);
    return { delay: Number(delay), rows: Number(rows) };
  });
  assert.equal(waves.length, 11, `横屏 4 批 + 竖屏 7 批，实际 ${waves.length} 批`);
  const landscape = waves.slice(0, 4);
  assert.deepEqual(
    landscape.map((wave) => wave.delay),
    [0, 0, 32, 32],
    '横屏必须是 0/0/32/32 两波'
  );
  const portrait = waves.slice(4);
  const delays = portrait.map((wave) => wave.delay);
  assert.deepEqual(delays, [0, 0, 0, 32, 32, 96, 96], '竖屏必须是 0/0/0/32/32/96/96 三波');
  assert.equal(
    portrait.reduce((sum, wave) => sum + wave.rows, 0),
    23,
    '竖屏批次行数总和必须等于设置项总数 23，漏行会直接少一个设置入口'
  );
  assert.ok(
    (panel.match(/<SheetEntranceProvider instant=\{instant\}>/g) || []).length === 2,
    '竖屏与横屏分支各需要一个 Provider 来发错峰序号，且都要接 instant'
  );
});

check('返回主面板不重播入场：instant 只在第一次出现时为 false', () => {
  // 从子面板返回会让主面板整块重新挂载。若继续走分批挂载 + 上浮，
  // 用户看到的就是"骨架闪一下、内容再浮上来"= 又加载了一遍。
  assert.ok(
    /instant\?: boolean;/.test(panel),
    '主面板必须接受 instant 开关'
  );
  assert.ok(
    /instant = false,/.test(entrance) && /instant: boolean;/.test(entrance),
    'Provider 必须支持 instant 且默认 false（默认仍播入场）'
  );
  assert.ok(
    /if \(!context \|\| instant\) return <> \{children\} <\/>;/.test(entrance) ||
      /if \(!context \|\| instant\) return <>\{children\}<\/>;/.test(entrance),
    'instant 下 SheetEntranceItem 必须直接渲染子节点，不再包一层位移'
  );
  assert.ok(
    /const mainPanelEnteredRef = useRef\(false\);/.test(sheet) &&
      /const mainPanelInstant = sheetPanel === 'main' && mainPanelEnteredRef\.current;/.test(sheet) &&
      /if \(sheetPanel === 'main'\) mainPanelEnteredRef\.current = true;/.test(sheet),
    '弹层必须在渲染期判定主面板是不是第一次出现'
  );
  assert.ok(
    /instant=\{mainPanelInstant\}/.test(sheet),
    '判定结果必须透传给主面板'
  );
});

check('卡片高度：主面板钉在 92%，不会一边上滑一边长高', () => {
  assert.ok(
    /minHeight: rootPanel && sheetPanel === 'main' \? '92%' : undefined,/.test(playerSheet),
    '主面板必须有 minHeight 92%'
  );
});

check('收拢影：面板切矮时垫卡片色并逐帧收拢到新高度（防"闪黑"与硬切）', () => {
  assert.ok(
    /!centeredSheet && sheetShadeHeight > 0 \?/.test(playerSheet),
    '必须渲染收拢影，且横屏居中卡片不需要'
  );
  assert.ok(
    /height: sheetShadeHeight,[\s\S]{0,200}?backgroundColor: theme\.colors\.card/.test(playerSheet),
    '收拢影必须用卡片底色，高度按旧高度铺满'
  );
  assert.ok(
    /const collapseSheetShade[\s\S]{0,400}?useNativeDriver: true/.test(playerSrc) &&
      /transform: \[\{ translateY: sheetShadeShift \}\]/.test(playerSheet),
    '收拢必须靠原生驱动的位移（Fabric 下改 height 实测不生效）'
  );
  assert.ok(
    /duration: MOTION\.duration\.standard,[\s\S]{0,60}?easing: MOTION\.easing\.inOut/.test(playerSrc),
    '收拢用正向标准档 200ms，不能用退场曲线（要有"停住"的收尾）'
  );
  assert.ok(
    /if \(nextHeight >= sheetShadeHeightRef\.current - 1\)/.test(playerSrc),
    '变高时应立即清掉影子，避免它挂在屏幕中间'
  );
  assert.ok(
    /setTimeout\(clearSheetShade, MOTION\.duration\.slow \+ 80\)/.test(playerSrc),
    '必须有兜底定时器：新面板高度不变时 onLayout 不再回调'
  );
  assert.ok(
    /sheetCollapseShade: \{[\s\S]{0,200}?borderTopLeftRadius: RADIUS\.modal,/.test(playerStyles),
    '收拢影顶边要和卡片同圆角，切矮后才接得上'
  );
});

check('防黑底：弹层 ScrollView 显式给卡片底色', () => {
  assert.ok(
    /transform: \[\{ translateX: sheetPanelOffset \}\][\s\S]{0,400}?backgroundColor: theme\.colors\.card,/.test(
      playerSheet
    ),
    'ScrollView 透明背景在安卓首帧会漏出窗口底色'
  );
});

check('样式：骨架行的形状约束', () => {
  assert.ok(/sheetGhostRow: \{[\s\S]{0,200}?minHeight: 54,/.test(playerStyles), '骨架行高应对齐真实行');
  assert.ok(/sheetGhostBar: \{[\s\S]{0,120}?height: 12,/.test(playerStyles), '骨架短条高度固定');
  assert.ok(
    /sheetGhostRow: \{[\s\S]{0,80}?flexDirection: 'row',/.test(playerStyles),
    '骨架行必须是横向排列，否则图标和短条会上下叠'
  );
});

console.log(`player-sheet-entrance: ${count} checks passed`);

