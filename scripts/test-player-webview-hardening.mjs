import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source =
  readFileSync(new URL('../src/ui/playerRuntime.tsx', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../src/ui/VideoStage.tsx', import.meta.url), 'utf8') +
  '\n' +
  readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

// 从 player.tsx 原样抽出白名单常量与 allowedWatchHost 纯函数做行为验证。
function loadWhitelist() {
  const start = source.indexOf('const WATCH_ALLOWED_HOSTS = [');
  const fnStart = source.indexOf('function allowedWatchHost');
  assert.ok(start >= 0 && fnStart > start, 'player.tsx 应包含 WATCH_ALLOWED_HOSTS 与 allowedWatchHost');
  const fnEnd = source.indexOf('\n}\n', fnStart);
  assert.ok(fnEnd > fnStart, 'allowedWatchHost 函数应闭合');
  // 仅剥离两处 TS 类型标注，其余逻辑原样执行。
  const js = source
    .slice(start, fnEnd + 3)
    .replace(/^export /gm, '')
    .replace(': ReadonlySet<string> =', ' =')
    .replace('function allowedWatchHost(url: string): string {', 'function allowedWatchHost(url) {');
  const code = js + '\n({ WATCH_ALLOWED_HOSTS, WATCH_ALLOWED_HOST_SET, WATCH_ORIGIN_WHITELIST, allowedWatchHost });';
  return vm.runInNewContext(code, {});
}

const { WATCH_ALLOWED_HOSTS, WATCH_ORIGIN_WHITELIST, allowedWatchHost } = loadWhitelist();

check('BUG-P2-5: originWhitelist 收紧为白名单 https 来源，不再使用 *', () => {
  assert.ok(!/originWhitelist=\{\[\s*['"]\*['"]\s*\]\}/.test(source), '不能保留 originWhitelist={[\'*\']}');
  assert.ok(
    source.includes('originWhitelist={WATCH_ORIGIN_WHITELIST}'),
    '应传入基于白名单生成的 originWhitelist'
  );
  assert.equal(WATCH_ORIGIN_WHITELIST.length, WATCH_ALLOWED_HOSTS.length);
  for (const origin of WATCH_ORIGIN_WHITELIST) {
    assert.match(origin, /^https:\/\/[a-z.]+$/, `来源必须为 https 主机：${origin}`);
  }
  assert.ok(WATCH_ORIGIN_WHITELIST.includes('https://m.youtube.com'));
});

check('BUG-P2-5: injectedJavaScript 仅注入主框架', () => {
  assert.ok(
    /<AnyWebView[\s\S]{0,3000}?injectedJavaScriptForMainFrameOnly/.test(source),
    '观看页 WebView 应显式开启 injectedJavaScriptForMainFrameOnly'
  );
});

check('BUG-P2-5: handleMessage 校验 nativeEvent.url 来源主机', () => {
  const start = source.indexOf('const handleMessage = (event: WebViewMessageEvent) => {');
  assert.ok(start >= 0, '应找到 handleMessage');
  const head = source.slice(start, start + 1200);
  const guardIndex = head.indexOf('allowedWatchHost(String(event.nativeEvent?.url');
  assert.ok(guardIndex > 0, 'handleMessage 应基于事件 url 校验来源');
  const firstTypeBranch = head.indexOf("message.type === 'cue-ended'");
  assert.ok(firstTypeBranch > guardIndex, '来源校验必须先于任何消息类型分发');
  assert.ok(
    /if \(!sourceHost\) return;/.test(head),
    '非白名单来源应直接丢弃'
  );
});

check('BUG-P2-5: onShouldStartLoadWithRequest 复用同一白名单', () => {
  const start = source.indexOf('const handleShouldStartLoadWithRequest =');
  const end = source.indexOf('\n  };', start);
  const block = source.slice(start, end);
  assert.ok(start >= 0 && block.includes('allowedWatchHost(url)'), '导航拦截应复用 allowedWatchHost');
  assert.ok(!block.includes('const allowedHosts = new Set'), '不应再维护重复的本地白名单');
  assert.ok(
    source.includes('onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}'),
    'VideoStage 应把导航拦截回调交给观看页 WebView'
  );
});

check('BUG-P2-5: allowedWatchHost 仅放行白名单 https 主机', () => {
  assert.equal(allowedWatchHost('https://m.youtube.com/watch?v=abc&hl=zh-CN'), 'm.youtube.com');
  assert.equal(allowedWatchHost('https://www.youtube.com/watch?v=abc'), 'www.youtube.com');
  assert.equal(allowedWatchHost('https://consent.youtube.com/m?continue=1'), 'consent.youtube.com');
  assert.equal(allowedWatchHost('https://M.YouTube.com:443/watch?v=1'), 'm.youtube.com');
  // 拒绝项
  for (const url of [
    'http://m.youtube.com/watch?v=abc',
    'https://evil.example/watch',
    'https://evil.example/?next=https://m.youtube.com/watch',
    'https://m.youtube.com.evil.example/watch',
    'https://m.youtube.com@evil.example/watch',
    'javascript:alert(1)//https://m.youtube.com',
    'about:blank',
    'data:text/html,<script>1</script>',
    '',
    null,
    undefined,
  ]) {
    assert.equal(allowedWatchHost(url), '', `应拒绝：${String(url)}`);
  }
});

check('观看页使用桌面版 www.youtube.com 与桌面 UA，启用原生 ABR', () => {
  assert.ok(
    source.includes('https://www.youtube.com/watch?v=${videoId}&hl=zh-CN&autoplay=0'),
    '播放页应加载桌面版 www.youtube.com 观看页'
  );
  assert.ok(!source.includes('https://m.youtube.com/watch?v=${videoId}'), '播放页不应再请求移动版 m.youtube.com');
  assert.ok(source.includes('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'iOS 应使用桌面 Safari UA');
  assert.ok(source.includes('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Android 应使用桌面 Chrome UA');
  assert.ok(!source.includes('Version/17.4 Mobile/15E148'), 'iOS 不应再使用移动 Safari UA');
  assert.ok(!source.includes('Chrome/124.0.0.0 Mobile Safari'), 'Android 不应再使用移动 Chrome UA');
  const webScript = readFileSync(new URL('../src/core/playerWebScript.ts', import.meta.url), 'utf8');
  assert.ok(webScript.includes('.ytp-spinner'), '应隐藏 YouTube 自带缓冲转圈，统一使用 Kissly 加载与缓冲提示');
});

check('单一加载转圈：首次加载复用缓冲白色转圈，去掉主题小圈与缓冲防抖', () => {
  const stage = readFileSync(new URL('../src/ui/VideoStage.tsx', import.meta.url), 'utf8');
  const bufferingHook = readFileSync(new URL('../src/ui/usePlayerBuffering.ts', import.meta.url), 'utf8');
  assert.equal((stage.match(/<ActivityIndicator/g) || []).length, 1, 'VideoStage 只能渲染一个转圈');
  assert.ok(!stage.includes('theme.colors.primary'), '首次加载层不再渲染主题色小圈');
  assert.ok(stage.includes('showCenterSpinner'), '首次加载与缓冲共用同一个显示条件');
  assert.ok(!bufferingHook.includes('setTimeout'), '缓冲状态立即同步，不再延时显示/隐藏');
  assert.ok(
    /showUnifiedSpinner && controlsVisible/.test(source) &&
      /showUnifiedSpinner && !controlsVisible/.test(source),
    '横屏控制栏显示与隐藏两种状态互斥，只保留一个白色转圈'
  );
  assert.ok(
    source.includes('posterVisible={videoPosterVisible}') &&
      source.includes('if (!stillBuffering && message.ready !== false)'),
    '首次加载阶段的海报遮罩要持续到真正出帧，之后才永久关闭'
  );
  assert.ok(
    stage.includes('posterVisible && !hideVideo && nativeVideo') &&
      !stage.includes('{videoLoading && !hideVideo && nativeVideo'),
    '海报层由独立首次播放状态控制，不再仅绑定 videoLoading'
  );
  const styles = readFileSync(new URL('../src/ui/playerStyles.ts', import.meta.url), 'utf8');
  assert.ok(styles.includes("backgroundColor: 'rgba(5,3,9,0.08)'"), '首次加载遮罩保持非常不明显');
  assert.ok(
    /progressTouch: \{ height: 34,/.test(styles) &&
      source.includes('onStartShouldSetResponderCapture={() => true}'),
    '进度条热区加大并捕获起手事件，防止拖动失效'
  );
});

console.log(`player-webview-hardening: ${count} checks passed`);