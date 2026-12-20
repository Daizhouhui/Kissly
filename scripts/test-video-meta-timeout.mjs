import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadInnertube({ httpJson, httpText }) {
  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/core/youtube/innertube.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }
  ).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    console,
    setTimeout,
    clearTimeout,
    require(id) {
      if (id === '../http') return { BROWSER_HEADERS: {}, httpJson, httpText };
      if (id === '../i18n') return { tr: (source) => source };
      if (id === './parse') {
        return {
          extractInitialPlayerResponse: () => null,
          parseCaptionText: () => [],
        };
      }
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  return module.exports;
}

// 1) 全部客户端超时时受总 deadline 约束，且前两个并发
{
  let active = 0;
  let maxActive = 0;
  let jsonCalls = 0;
  let htmlCalls = 0;
  const { getVideoMeta, VIDEO_META_TOTAL_TIMEOUT_MS, VIDEO_META_CLIENT_TIMEOUT_MS } =
    loadInnertube({
      httpJson: (_url, options) => {
        jsonCalls += 1;
        active += 1;
        maxActive = Math.max(maxActive, active);
        return new Promise((resolve) => {
          setTimeout(() => {
            active -= 1;
            resolve(null);
          }, options.timeoutMs);
        });
      },
      httpText: async () => {
        htmlCalls += 1;
        return { status: 200, text: '' };
      },
    });
  assert.equal(VIDEO_META_TOTAL_TIMEOUT_MS, 25000);
  assert.equal(VIDEO_META_CLIENT_TIMEOUT_MS, 10000);
  const startedAt = Date.now();
  await assert.rejects(
    getVideoMeta('v', { totalTimeoutMs: 240, clientTimeoutMs: 180 }),
    /无法读取/
  );
  const elapsed = Date.now() - startedAt;
  assert.equal(maxActive, 2, 'first two clients should run concurrently');
  assert.ok(jsonCalls <= 3, `total deadline must cap client attempts (got ${jsonCalls})`);
  assert.equal(htmlCalls, 0, 'deadline expired, watch fallback must be skipped');
  assert.ok(elapsed >= 220 && elapsed < 500, `total deadline should bound runtime (got ${elapsed}ms)`);
}

// 2) 首个客户端返回字幕后立即结束，不等另一个并发客户端
{
  const { getVideoMeta } = loadInnertube({
    httpJson: (_url, options) => {
      const version = options.body?.context?.client?.clientVersion;
      if (version === '21.03.36') {
        return Promise.resolve({
          videoDetails: {
            videoId: 'v1',
            title: 't',
            author: 'a',
            lengthSeconds: 12,
          },
          captions: {
            playerCaptionsTracklistRenderer: {
              captionTracks: [
                {
                  baseUrl: 'https://example.com/caption',
                  languageCode: 'en',
                  name: { simpleText: 'English' },
                },
              ],
            },
          },
        });
      }
      return new Promise((resolve) => setTimeout(() => resolve(null), 200));
    },
    httpText: async () => ({ status: 200, text: '' }),
  });
  const startedAt = Date.now();
  const meta = await getVideoMeta('v1', { totalTimeoutMs: 500, clientTimeoutMs: 200 });
  const elapsed = Date.now() - startedAt;
  assert.equal(meta.title, 't');
  assert.equal(meta.captionTracks.length, 1);
  assert.ok(elapsed < 120, `should return as soon as the first client has captions (got ${elapsed}ms)`);
}

console.log('video-meta-timeout: 7 assertions passed');