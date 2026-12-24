import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { loadTsModule } from './ts-module-loader.mjs';

const {
  findMatchingWebdavProfile,
  newWebdavProfileId,
  normalizeWebdavProfiles,
  upsertWebdavProfile,
  webdavServerUrlError,
} = loadTsModule(new URL('../src/core/webdavProfileModel.ts', import.meta.url));

let count = 0;
function check(name, fn) {
  fn();
  count += 1;
  console.log(`  ok ${count}. ${name}`);
}

check('a saved profile list drops broken rows and repairs defaults', () => {
  const profiles = normalizeWebdavProfiles([
    null,
    { id: '', url: 'https://a.example.com' },
    { id: 'one', name: '', providerId: 7, url: 'https://a.example.com', username: ' A ', folder: '/Kissly/' },
    { id: 'one', name: 'duplicate', url: 'https://b.example.com' },
    { id: 'two', name: '备份', url: 'https://b.example.com', username: 'B', folder: 'Backup', updatedAt: 'not-a-number' },
  ]);
  assert.equal(profiles.length, 2);
  assert.equal(profiles[0].id, 'one');
  assert.equal(profiles[0].name, 'WebDAV');
  assert.equal(profiles[0].providerId, '');
  assert.equal(profiles[0].username, 'A');
  assert.equal(profiles[0].folder, 'Kissly');
  assert.equal(profiles[1].id, 'two');
  assert.equal(profiles[1].folder, 'Backup');
  assert.equal(profiles[1].updatedAt, 0);
});

check('profile matching ignores a trailing slash and username case', () => {
  const profiles = normalizeWebdavProfiles([
    {
      id: 'one',
      name: '坚果云',
      url: 'https://dav.jianguoyun.com/dav/',
      username: 'Me@Example.com',
      folder: 'Kissly',
    },
  ]);
  const match = findMatchingWebdavProfile(profiles, {
    url: ' https://dav.jianguoyun.com/dav ',
    username: 'me@example.com',
    folder: '/Kissly/',
  });
  assert.equal(match?.id, 'one');
  assert.equal(
    findMatchingWebdavProfile(profiles, {
      url: 'https://dav.jianguoyun.com/dav/',
      username: 'me@example.com',
      folder: 'Other',
    }),
    undefined
  );
});

check('saving the same profile updates it in place', () => {
  const profiles = normalizeWebdavProfiles([
    {
      id: 'one',
      name: '坚果云',
      url: 'https://dav.jianguoyun.com/dav/',
      username: 'a@example.com',
      folder: 'Kissly',
    },
    {
      id: 'two',
      name: 'Koofr',
      url: 'https://app.koofr.net/dav/Koofr',
      username: 'b@example.com',
      folder: 'Kissly',
    },
  ]);
  const next = upsertWebdavProfile(profiles, {
    ...profiles[0],
    username: 'new@example.com',
    updatedAt: 123,
  });
  assert.equal(next.length, 2);
  assert.equal(next[0].id, 'one');
  assert.equal(next[0].username, 'new@example.com');
  assert.equal(next[0].updatedAt, 123);
  assert.equal(next[1].id, 'two');
});

check('a new saved profile gets a stable prefix and a unique id', () => {
  const first = newWebdavProfileId();
  const second = newWebdavProfileId();
  assert.match(first, /^webdav-/);
  assert.match(second, /^webdav-/);
  assert.notEqual(first, second);
});

check('BUG-P2-3: WebDAV 地址只允许 https，http 仅本机回环豁免', () => {
  assert.equal(webdavServerUrlError('https://dav.jianguoyun.com/dav/'), null);
  assert.equal(webdavServerUrlError('  https://webdav.pcloud.com  '), null);
  assert.equal(webdavServerUrlError('http://localhost:5005'), null);
  assert.equal(webdavServerUrlError('http://127.0.0.1:8080/dav'), null);
  assert.equal(webdavServerUrlError('http://[::1]:5005'), null);

  const plainHttp = webdavServerUrlError('http://dav.example.com/dav');
  assert.ok(plainHttp && plainHttp.includes('https://'), '明文 http 应给出中文提示');
  assert.ok(plainHttp.includes('账号密码'), '提示说明凭据泄露原因');
  const ftp = webdavServerUrlError('ftp://dav.example.com');
  assert.ok(ftp && ftp.includes('https://'));
  const blank = webdavServerUrlError('   ');
  assert.ok(blank && blank.includes('请填写'));
  const bad = webdavServerUrlError('not a url');
  assert.ok(bad && bad.includes('格式不正确'));
  // 掩盖解析差异：https 带端口/路径允许
  assert.equal(webdavServerUrlError('https://nas.example.com:8443/dav'), null);
});

check('BUG-P2-3: 保存与 WebdavClient 构造都经过 https 校验', () => {
  const clientSource = readFileSync(
    new URL('../src/core/sync/webdav.ts', import.meta.url),
    'utf8'
  );
  assert.ok(
    /constructor\(config: WebDavConfig\) \{[\s\S]{0,240}?webdavServerUrlError\(config\.url\)[\s\S]{0,120}?if \(urlError\) throw new Error\(urlError\)/.test(
      clientSource
    ),
    'WebdavClient 构造应拒绝非 https 地址'
  );
  // persist() 已从设置页搬到 useWebdavForm，契约跟着走。
  const formSource = readFileSync(
    new URL('../src/hooks/useWebdavForm.ts', import.meta.url),
    'utf8'
  );
  assert.ok(
    /const nextConfig = \{[\s\S]{0,300}?webdavServerUrlError\(nextConfig\.url\)[\s\S]{0,80}?if \(urlError\) throw new Error\(urlError\)/.test(
      formSource
    ),
    'persist() 保存前应校验地址'
  );
});

console.log(`webdav-profiles: ${count} assertions passed`);
