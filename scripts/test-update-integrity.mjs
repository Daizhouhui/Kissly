import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

register('./ts-resolve.mjs', import.meta.url);

const {
  createSha256,
  decodeBase64ToBytes,
  extractApkSha256,
  normalizeSha256,
  sha256Bytes,
} = await import('../src/core/sha256.ts');

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

function nodeSha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

check('标准测试向量：空串与 abc', () => {
  assert.equal(
    sha256Bytes(new Uint8Array(0)),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    sha256Bytes(new TextEncoder().encode('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

check('任意分片更新（含跨 64 字节边界）结果与 Node crypto 一致', () => {
  const data = new Uint8Array(10000);
  let seed = 0x12345678;
  for (let i = 0; i < data.length; i += 1) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    data[i] = seed & 0xff;
  }
  const expected = nodeSha256(Buffer.from(data));
  const digest = createSha256();
  const sizes = [1, 7, 55, 56, 63, 64, 65, 127, 128, 129, 333, 1024];
  let offset = 0;
  let index = 0;
  while (offset < data.length) {
    const size = sizes[index % sizes.length];
    digest.update(data.subarray(offset, Math.min(data.length, offset + size)));
    offset += size;
    index += 1;
  }
  assert.equal(digest.digestHex(), expected);

  // 一次性灌入也应一致
  assert.equal(sha256Bytes(data), expected);
});

check('Base64 解码与 Buffer 一致（含 padding 与空白）', () => {
  const source = Buffer.from('Kissly APK 校验 test data 1234567890!');
  for (const sliceEnd of [1, 2, 3, 4, 17, source.length]) {
    const slice = source.subarray(0, sliceEnd);
    const encoded = slice.toString('base64');
    const decoded = Buffer.from(decodeBase64ToBytes(encoded));
    assert.deepEqual(decoded, slice, `sliceEnd=${sliceEnd}`);
  }
  assert.deepEqual(
    Buffer.from(decodeBase64ToBytes('aGVs\nbG8=')),
    Buffer.from('hello')
  );
  assert.throws(() => decodeBase64ToBytes('***'), /非法字符/);
});

check('normalizeSha256 只接受 64 位十六进制', () => {
  const valid = 'A'.repeat(64);
  assert.equal(normalizeSha256(` ${valid} `), 'a'.repeat(64));
  assert.equal(normalizeSha256('a'.repeat(63)), null);
  assert.equal(normalizeSha256('g'.repeat(64)), null);
  assert.equal(normalizeSha256(undefined), null);
});

check('extractApkSha256 解析 CI release notes 与 API digest', () => {
  const hash = 'b'.repeat(64).toUpperCase();
  const notes = [
    '# Kissly v1.3.17',
    '',
    '### 校验值（SHA256）',
    '',
    `- \`kissly-android.apk\`：\`${hash}\``,
  ].join('\n');
  assert.equal(extractApkSha256(notes), 'b'.repeat(64));
  assert.equal(extractApkSha256(`sha256:${hash}`), 'b'.repeat(64));
  assert.equal(
    extractApkSha256(`<div>kissly-android.apk</code>：<code>${hash}</code></div>`),
    'b'.repeat(64)
  );
  assert.equal(extractApkSha256('no checksum here'), null);
  assert.equal(extractApkSha256(''), null);
  assert.equal(extractApkSha256(null), null);
});

check('BUG-P2-4: 下载后校验、失败删包、进度展示链路存在', () => {
  const moreSource = readFileSync(
    new URL('../app/settings/more.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    /verifyFileSha256\(result\.uri, expectedSha256/.test(moreSource),
    '下载完成后应校验 SHA256'
  );
  assert.ok(
    /catch \(error\) \{[\s\S]{0,320}?FileSystem\.deleteAsync\(result\.uri[\s\S]{0,120}?throw error;/.test(
      moreSource
    ),
    '校验失败应删除安装包并抛出错误'
  );
  assert.ok(moreSource.includes('正在校验安装包'), '应有校验进度文案');
  const integritySource = readFileSync(
    new URL('../src/core/updateIntegrity.ts', import.meta.url),
    'utf8'
  );
  assert.ok(
    /position,[\s\S]{0,60}?length,/.test(integritySource),
    '应分片读取文件（position/length）'
  );
});

check('P2-7 safeUpdateFileName 拦截路径穿越、空名与不可见字符', () => {
  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/core/updateCache.ts', import.meta.url), 'utf8'),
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
    require(id) {
      if (id === 'expo-file-system/legacy') return { cacheDirectory: '/cache/' };
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  const { safeUpdateFileName } = module.exports;
  assert.equal(safeUpdateFileName('../../evil.apk', '1.0.0'), 'evil.apk');
  assert.equal(safeUpdateFileName('..', '1.0.0'), 'kissly-1.0.0.apk');
  assert.equal(safeUpdateFileName('.', '1.0.0'), 'kissly-1.0.0.apk');
  assert.equal(safeUpdateFileName('', '1.0.0'), 'kissly-1.0.0.apk');
  assert.equal(safeUpdateFileName('  \u200b\u0000 ', '1.0.0'), 'kissly-1.0.0.apk');
  assert.equal(safeUpdateFileName('dir\\sub\\update.apk', '1.0.0'), 'update.apk');
  assert.equal(safeUpdateFileName('bad\u202ename.apk', '1.0.0'), 'badname.apk');
});

check('P2-7 更新安装 fail-closed：缺少有效 SHA256 直接取消且始终校验', () => {
  const moreSource = readFileSync(
    new URL('../app/settings/more.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    /if \(!expectedSha256\)[\s\S]{0,400}?return;/.test(moreSource),
    '缺少有效 SHA256 必须在下载前直接返回'
  );
  assert.ok(
    !/if \(release\.sha256\)\s*\{/.test(moreSource),
    '有效 SHA256 校验不能再放在可选 if 分支里'
  );
  assert.ok(
    /verifyFileSha256\(result\.uri, expectedSha256/.test(moreSource),
    '有效更新必须执行校验'
  );
});

console.log(`update-integrity: ${count} checks passed`);