import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { resolve } from 'node:path';

import { createManualClock } from '../../foundation/clock';
import { createHttpClient, type FetchLike } from '../../foundation/http';
import { AppError, err } from '../../foundation/result';
import {
  createWordEntry,
  type FavoriteItem,
  type HistoryItem,
  type SentenceFavorite,
  type WordEntry,
} from '../../learning';
import { AUTO_SYNC_INTERVAL_MS, AUTO_SYNC_RETRY_INTERVAL_MS } from '../autoSync';
import { createSyncFacade } from '../facade';
import { PROGRESS_MIN_INTERVAL_MS } from '../progressThrottle';
import { createSyncService } from '../service';
import {
  createWebDavTransport,
  decodeUtf8,
  encodeUtf8,
  encodeWebdavPath,
  isSyncConflictError,
  SyncConflictError,
  utf8ToBase64,
  type WebDavTransport,
} from '../transport';
import { SYNC_FILES, type SyncTransport } from '../types';
import { createMemorySyncAdapter } from '../../../../test/support/memorySyncAdapter';

/**
 * Integration tests against a real WebDAV server (RFC 4918).
 *
 * They only run when WEBDAV_TEST_URL / WEBDAV_TEST_USER / WEBDAV_TEST_PASS are
 * set; CI has no WebDAV server, so the suite is skipped there. Each test uses
 * its own folder under the configured account and removes it afterwards.
 */

const WEBDAV_URL = (process.env.WEBDAV_TEST_URL ?? '').trim();
const WEBDAV_USER = (process.env.WEBDAV_TEST_USER ?? '').trim();
const WEBDAV_PASS = process.env.WEBDAV_TEST_PASS ?? '';
const hasWebdavEnv = Boolean(WEBDAV_URL && WEBDAV_USER && WEBDAV_PASS);
const describeIntegration = hasWebdavEnv ? describe : describe.skip;

const baseUrl = WEBDAV_URL.replace(/\/+$/, '');
const authHeader = `Basic ${utf8ToBase64(`${WEBDAV_USER}:${WEBDAV_PASS}`)}`;

const fixtureDir = resolve(__dirname, '../../../../test/fixtures/sync');

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(fixtureDir, name), 'utf8')) as T;
}

function serverBasePath(): string {
  return new URL(baseUrl).pathname.replace(/\/+$/, '');
}

/**
 * jest-expo installs expo/fetch as the global fetch, which talks to a stubbed
 * native module in tests. Integration tests need real sockets, so they use
 * Node's http/https modules directly (also injected into the foundation
 * HttpClient).
 */
type NodeFetchResponse = {
  status: number;
  url: string;
  headers: Record<string, string>;
  text(): Promise<string>;
};

const nodeFetchRaw = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string | Uint8Array;
    signal?: AbortSignal;
  },
): Promise<NodeFetchResponse> =>
  new Promise<NodeFetchResponse>((resolveResponse, reject) => {
    const target = new URL(url);
    const requester = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = requester(
      target,
      { method: init.method, headers: init.headers, agent: false },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(response.headers)) {
            if (typeof value === 'string') headers[key.toLowerCase()] = value;
            else if (Array.isArray(value)) headers[key.toLowerCase()] = value.join(', ');
          }
          resolveResponse({
            status: response.statusCode ?? 0,
            url,
            headers,
            text: async () => Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    request.on('error', reject);
    if (init.signal) {
      if (init.signal.aborted) {
        request.destroy(new Error('aborted'));
        return;
      }
      init.signal.addEventListener('abort', () => request.destroy(new Error('aborted')), {
        once: true,
      });
    }
    if (init.body !== undefined) request.write(init.body);
    request.end();
  });

const nodeFetch: FetchLike = nodeFetchRaw;

type RawResponse = { status: number; text: string; etag: string };

async function rawRequest(
  method: string,
  path: string,
  init: { body?: string; headers?: Record<string, string> } = {},
): Promise<RawResponse> {
  const url = `${baseUrl}/${encodeWebdavPath(path.replace(/^\/+/, ''))}`;
  const response = await nodeFetchRaw(url, {
    method,
    headers: { Authorization: authHeader, ...(init.headers ?? {}) },
    body: init.body,
  });
  return {
    status: response.status,
    text: await response.text(),
    etag: response.headers?.etag ?? '',
  };
}

async function ensureRawFolder(folder: string): Promise<void> {
  const response = await rawRequest('MKCOL', folder);
  expect([201, 301, 405]).toContain(response.status);
}

async function writeServerRaw(folder: string, file: string, body: string): Promise<void> {
  const response = await rawRequest('PUT', `${folder}/${file}`, {
    body,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
  expect([200, 201, 204]).toContain(response.status);
}

async function writeServerJson(folder: string, file: string, value: unknown): Promise<void> {
  await writeServerRaw(folder, file, JSON.stringify(value));
}

async function readServerJson<T>(folder: string, file: string): Promise<T | null> {
  const response = await rawRequest('GET', `${folder}/${file}`);
  if (response.status === 404) return null;
  expect(response.status).toBe(200);
  return JSON.parse(response.text) as T;
}

async function propfindDepth1(path: string): Promise<RawResponse> {
  const withSlash = await rawRequest('PROPFIND', `${path}/`, { headers: { Depth: '1' } });
  if (withSlash.status === 207) return withSlash;
  const withoutSlash = await rawRequest('PROPFIND', path, { headers: { Depth: '1' } });
  return withoutSlash.status === 404 ? withSlash : withoutSlash;
}

async function listFolder(folder: string): Promise<string[]> {
  const response = await rawRequest('PROPFIND', `${folder}/`, { headers: { Depth: '1' } });
  expect(response.status).toBe(207);
  const selfPath = `${serverBasePath()}/${folder}`;
  const names: string[] = [];
  for (const match of response.text.matchAll(/<D:href>([^<]+)<\/D:href>/g)) {
    const decoded = decodeURIComponent(match[1]).replace(/\/+$/, '');
    if (decoded === selfPath) continue;
    names.push(decoded.slice(selfPath.length + 1));
  }
  return names.sort();
}

async function deleteTree(path: string): Promise<void> {
  const propfind = await propfindDepth1(path);
  if (propfind.status === 404) return;
  if (propfind.status === 207) {
    const basePath = serverBasePath();
    const selfPath = `${basePath}/${path}`;
    for (const match of propfind.text.matchAll(/<D:href>([^<]+)<\/D:href>/g)) {
      const decoded = decodeURIComponent(match[1]).replace(/\/+$/, '');
      if (decoded === selfPath) continue;
      const child = decoded.startsWith(`${basePath}/`)
        ? decoded.slice(basePath.length + 1)
        : decoded;
      await deleteTree(child);
    }
  }
  const removed = await rawRequest('DELETE', path);
  if (removed.status === 301) {
    // Apache mod_dir redirects collection DELETE to the trailing-slash URL.
    await rawRequest('DELETE', `${path}/`);
  }
}

async function waitForServerFile<T>(
  folder: string,
  file: string,
  timeoutMs = 5000,
): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await readServerJson<T>(folder, file);
    if (value !== null) return value;
    if (Date.now() > deadline) return null;
    await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
}

function makeTransport(
  folder: string,
  overrides: { username?: string; password?: string } = {},
): WebDavTransport {
  return createWebDavTransport({
    url: baseUrl,
    username: overrides.username ?? WEBDAV_USER,
    password: overrides.password ?? WEBDAV_PASS,
    folder,
    http: createHttpClient({ fetchImpl: nodeFetch }),
    timeoutMs: 10_000,
  });
}

const localFavorites: FavoriteItem[] = [
  {
    videoId: 'vA',
    title: 'Local A',
    author: 'Author A',
    thumbnail: 'https://img/a.jpg',
    savedAt: 1000,
  },
  { videoId: 'vB', title: 'Local B', author: 'Author B', savedAt: 2000 },
];

const localSentences: SentenceFavorite[] = [
  {
    id: 's1',
    videoId: 'vid1',
    videoTitle: 'Video 1',
    videoAuthor: 'Channel 1',
    start: 1,
    end: 2,
    text: 'Local sentence 1',
    translation: '本地译文 1',
    savedAt: 100,
  },
  {
    id: 's2',
    videoId: 'vid2',
    videoTitle: 'Video 2',
    videoAuthor: 'Channel 2',
    start: 5,
    end: 6,
    text: 'Local sentence 2',
    savedAt: 200,
  },
];

const localVocabulary: WordEntry[] = [
  {
    id: 'w:apple',
    word: 'apple',
    meaning: '苹果（本地）',
    sentence: 'An apple.',
    videoId: 'vid1',
    createdAt: 100,
    mastery: 'learning',
    reviewCount: 2,
    dueAt: 500,
    updatedAt: 400,
  },
  {
    id: 'w:banana',
    word: 'banana',
    meaning: '香蕉',
    sentence: '',
    videoId: 'vid2',
    createdAt: 200,
    mastery: 'new',
    reviewCount: 0,
    dueAt: 200,
    updatedAt: 200,
  },
];

const localHistory: HistoryItem[] = [
  {
    videoId: 'v1',
    title: 'Local title 1',
    author: 'Local author',
    savedAt: 100,
    lastWatchedAt: 1000,
    progress: 0.9,
    resumeAt: 900,
    duration: 1000,
  },
  {
    videoId: 'v2',
    title: 'Local title 2',
    author: 'Author 2',
    savedAt: 200,
    lastWatchedAt: 2000,
    progress: 0.2,
    resumeAt: 0,
    duration: 1000,
  },
];

const localSubscriptions = [
  { channelId: 'C', title: 'Channel C', handle: '@C', addedAt: 300, order: 0 },
  { channelId: 'A', title: 'Channel A', handle: '@A', addedAt: 100, order: 1 },
];

describeIntegration('sync integration against a real WebDAV server', () => {
  let runId = '';
  let folderCounter = 0;
  const foldersToClean: string[] = [];

  beforeAll(() => {
    runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  });

  afterEach(async () => {
    while (foldersToClean.length > 0) {
      const folder = foldersToClean.pop();
      if (folder) await deleteTree(folder);
    }
  });

  function nextFolder(label: string): string {
    folderCounter += 1;
    const folder = `Kissly-e2e-${runId}-${folderCounter}-${label}`;
    foldersToClean.push(folder);
    return folder;
  }

  it('connects, creates folders parent-first and rejects bad credentials', async () => {
    const folder = nextFolder('connect');
    const transport = makeTransport(folder);
    expect(await transport.test()).toEqual({ ok: true, value: undefined });
    expect(await transport.test()).toEqual({ ok: true, value: undefined });

    const clock = createManualClock(1000);
    const device = createMemorySyncAdapter({ clock });
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    expect(await service.testConnection()).toEqual({ ok: true, value: undefined });

    const badAuth = makeTransport(folder, { password: 'definitely-wrong-password' });
    const badResult = await badAuth.test();
    expect(badResult.ok).toBe(false);
    if (!badResult.ok) {
      expect(badResult.error.kind).toBe('auth');
      expect(badResult.error.code).toBe('webdav-auth');
    }

    const nested = `${folder}/Backups/备份 目录/Kissly`;
    const nestedTransport = makeTransport(nested);
    expect(await nestedTransport.test()).toEqual({ ok: true, value: undefined });
    const payload = encodeUtf8('{"version":2,"items":[]}');
    expect((await nestedTransport.put('favorites.json', payload)).ok).toBe(true);
    const read = await nestedTransport.get('favorites.json');
    expect(read.ok && read.value && decodeUtf8(read.value.data)).toBe('{"version":2,"items":[]}');
  });

  it('uploads and downloads bytes, and enforces If-Match optimistic locking', async () => {
    const folder = nextFolder('roundtrip');
    const transport = makeTransport(folder);
    expect(await transport.ensureFolder()).toEqual({ ok: true, value: undefined });
    expect(await transport.get('missing.json')).toEqual({ ok: true, value: null });

    const first = encodeUtf8(JSON.stringify({ version: 2, title: '中文 😀', items: [] }));
    const firstPut = await transport.put('favorites.json', first);
    expect(firstPut.ok).toBe(true);

    const read = await transport.get('favorites.json');
    expect(read.ok).toBe(true);
    if (!read.ok || !read.value) throw new Error('expected favorites.json on the server');
    expect(decodeUtf8(read.value.data)).toBe(decodeUtf8(first));
    expect(read.value.etag).not.toBe('');

    const second = encodeUtf8(JSON.stringify({ version: 2, title: '更新', items: [1] }));
    const secondPut = await transport.put('favorites.json', second, read.value.etag);
    expect(secondPut.ok).toBe(true);

    const stale = await transport.put('favorites.json', encodeUtf8('{}'), read.value.etag);
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(isSyncConflictError(stale.error)).toBe(true);
      expect(stale.error).toBeInstanceOf(SyncConflictError);
      expect(stale.error.details?.status).toBe(412);
    }

    const after = await transport.get('favorites.json');
    expect(after.ok && after.value && decodeUtf8(after.value.data)).toBe(decodeUtf8(second));
  });

  it('syncs all seven domains end to end between two clients', async () => {
    const folder = nextFolder('full');
    const clockA = createManualClock(1000);
    const clockB = createManualClock(2000);
    const deviceA = createMemorySyncAdapter({
      clock: clockA,
      settings: { sourceLang: 'en', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 1000, targetLang: 1000, learningLang: 1000 },
      updatedAt: 1000,
      subscriptions: [
        { channelId: 'UC_A', title: 'Channel A', handle: '@a', addedAt: 1000, order: 0 },
      ],
      subscriptionOrderUpdatedAt: 1000,
    });
    const deviceB = createMemorySyncAdapter({
      clock: clockB,
      settings: { sourceLang: 'en', targetLang: 'ja', learningLang: 'en' },
      stamps: { sourceLang: 1000, targetLang: 2000, learningLang: 1000 },
      updatedAt: 2000,
      subscriptions: [
        { channelId: 'UC_B', title: 'Channel B', handle: '@b', addedAt: 2000, order: 0 },
      ],
      subscriptionOrderUpdatedAt: 2000,
    });

    await deviceA.repos.favorites.toggle({
      videoId: 'favA',
      title: 'Fav A',
      author: 'Author A',
      savedAt: 1000,
    });
    await deviceA.repos.sentences.toggle({
      id: 'sA',
      videoId: 'vidA',
      videoTitle: 'Video A',
      videoAuthor: 'Ch A',
      start: 1,
      end: 2,
      text: 'Sentence A',
      translation: '句子 A',
      savedAt: 1000,
    });
    await deviceA.repos.vocabulary.add(
      createWordEntry({
        word: 'apple',
        meaning: '苹果',
        sentence: 'An apple.',
        videoId: 'vidA',
        now: 1000,
      }),
    );
    await deviceA.repos.history.record(
      {
        videoId: 'histA',
        title: 'History A',
        author: 'Author A',
        progress: 0.5,
        resumeAt: 500,
        duration: 1000,
      },
      1000,
    );
    await deviceA.repos.history.record(
      {
        videoId: 'shared',
        title: 'Shared',
        author: 'Author',
        progress: 0.9,
        resumeAt: 900,
        duration: 1000,
      },
      1000,
    );

    await deviceB.repos.favorites.toggle({
      videoId: 'favB',
      title: 'Fav B',
      author: 'Author B',
      savedAt: 2000,
    });
    await deviceB.repos.sentences.toggle({
      id: 'sB',
      videoId: 'vidB',
      videoTitle: 'Video B',
      videoAuthor: 'Ch B',
      start: 3,
      end: 4,
      text: 'Sentence B',
      savedAt: 2000,
    });
    await deviceB.repos.vocabulary.add(
      createWordEntry({
        word: 'banana',
        meaning: '香蕉',
        sentence: 'A banana.',
        videoId: 'vidB',
        now: 2000,
      }),
    );
    await deviceB.repos.history.record(
      {
        videoId: 'histB',
        title: 'History B',
        author: 'Author B',
        progress: 0.3,
        resumeAt: 300,
        duration: 1000,
      },
      2000,
    );
    await deviceB.repos.history.record(
      {
        videoId: 'shared',
        title: 'Shared',
        author: 'Author',
        progress: 0.2,
        resumeAt: 0,
        duration: 1000,
      },
      2000,
    );

    const serviceA = createSyncService({
      transport: makeTransport(folder),
      adapter: deviceA.adapter,
      clock: clockA,
    });
    const serviceB = createSyncService({
      transport: makeTransport(folder),
      adapter: deviceB.adapter,
      clock: clockB,
    });

    const first = await serviceA.syncNow();
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.value).toMatchObject({
        subscriptions: 1,
        favorites: 1,
        sentences: 1,
        vocabulary: 1,
        progress: 2,
      });
    }
    const second = await serviceB.syncNow();
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.value).toMatchObject({
        subscriptions: 2,
        favorites: 2,
        sentences: 2,
        vocabulary: 2,
        progress: 3,
      });
    }
    const third = await serviceA.syncNow();
    expect(third.ok).toBe(true);
    if (third.ok) {
      expect(third.value).toMatchObject({
        subscriptions: 2,
        favorites: 2,
        sentences: 2,
        vocabulary: 2,
        progress: 3,
      });
    }

    const favoritesA = await deviceA.repos.favorites.list();
    expect(favoritesA.ok && favoritesA.value.map((item) => item.videoId)).toEqual(['favB', 'favA']);
    const favoritesB = await deviceB.repos.favorites.list();
    expect(favoritesB.ok && favoritesB.value.map((item) => item.videoId)).toEqual(['favB', 'favA']);
    const sentencesA = await deviceA.repos.sentences.list();
    expect(sentencesA.ok && sentencesA.value.map((item) => item.id)).toEqual(['sB', 'sA']);
    const vocabularyA = await deviceA.repos.vocabulary.list();
    expect(vocabularyA.ok && vocabularyA.value.map((item) => item.word)).toEqual([
      'banana',
      'apple',
    ]);
    const historyA = await deviceA.repos.history.list();
    const historyItems = historyA.ok ? historyA.value : [];
    expect(historyItems.map((item) => item.videoId).sort()).toEqual(['histA', 'histB', 'shared']);
    expect(historyItems.find((item) => item.videoId === 'shared')).toMatchObject({
      resumeAt: 0,
      progress: 0.9,
      lastWatchedAt: 2000,
    });
    const historyB = await deviceB.repos.history.list();
    expect(historyB.ok && historyB.value.find((item) => item.videoId === 'shared')).toMatchObject({
      resumeAt: 0,
      progress: 0.9,
      lastWatchedAt: 2000,
    });
    expect(deviceA.getSubscriptions().items.map((item) => item.channelId)).toEqual([
      'UC_B',
      'UC_A',
    ]);
    expect(deviceB.getSubscriptions().items.map((item) => item.channelId)).toEqual([
      'UC_B',
      'UC_A',
    ]);
    expect(deviceA.getSettings()).toMatchObject({
      sourceLang: 'en',
      targetLang: 'ja',
      learningLang: 'en',
    });
    expect(deviceB.getSettings()).toMatchObject({
      sourceLang: 'en',
      targetLang: 'ja',
      learningLang: 'en',
    });

    expect(await listFolder(folder)).toEqual([
      'favorites.json',
      'progress.json',
      'sentences.json',
      'settings.json',
      'subscriptions.json',
      'vocabulary.json',
    ]);

    const favoritesFile = await readServerJson<Record<string, unknown>>(
      folder,
      SYNC_FILES.favorites,
    );
    expect(Object.keys(favoritesFile ?? {}).sort()).toEqual([
      'deleted',
      'items',
      'updatedAt',
      'version',
    ]);
    expect(favoritesFile?.version).toBe(2);
    const favoriteItems = (favoritesFile?.items ?? []) as Array<Record<string, unknown>>;
    expect(favoriteItems.map((item) => item.videoId)).toEqual(['favB', 'favA']);
    for (const item of favoriteItems) {
      expect(Object.keys(item).sort()).toEqual(['author', 'savedAt', 'title', 'videoId']);
      expect(item).not.toHaveProperty('progress');
      expect(item).not.toHaveProperty('resumeAt');
    }

    const sentencesFile = await readServerJson<Record<string, unknown>>(
      folder,
      SYNC_FILES.sentences,
    );
    expect(Object.keys(sentencesFile ?? {}).sort()).toEqual([
      'deleted',
      'items',
      'updatedAt',
      'version',
    ]);
    expect(sentencesFile?.version).toBe(2);
    const sentenceItems = (sentencesFile?.items ?? []) as Array<Record<string, unknown>>;
    expect(sentenceItems.map((item) => item.id)).toEqual(['sB', 'sA']);
    expect(Object.keys(sentenceItems[0]).sort()).toEqual([
      'end',
      'id',
      'savedAt',
      'start',
      'text',
      'videoAuthor',
      'videoId',
      'videoTitle',
    ]);

    const vocabularyFile = await readServerJson<Record<string, unknown>>(
      folder,
      SYNC_FILES.vocabulary,
    );
    expect(Object.keys(vocabularyFile ?? {}).sort()).toEqual([
      'deleted',
      'items',
      'updatedAt',
      'version',
    ]);
    expect(vocabularyFile?.version).toBe(2);
    const vocabularyItems = (vocabularyFile?.items ?? []) as Array<Record<string, unknown>>;
    expect(vocabularyItems.map((item) => item.word)).toEqual(['banana', 'apple']);
    expect(Object.keys(vocabularyItems[0]).sort()).toEqual([
      'createdAt',
      'dueAt',
      'id',
      'mastery',
      'meaning',
      'reviewCount',
      'sentence',
      'updatedAt',
      'videoId',
      'word',
    ]);

    const progressFile = await readServerJson<Record<string, unknown>>(folder, SYNC_FILES.progress);
    expect(Object.keys(progressFile ?? {}).sort()).toEqual([
      'deleted',
      'items',
      'updatedAt',
      'version',
    ]);
    expect(progressFile?.version).toBe(1);
    const progressItems = (progressFile?.items ?? []) as Array<Record<string, unknown>>;
    expect(progressItems.map((item) => item.videoId).sort()).toEqual(['histA', 'histB', 'shared']);
    expect(Object.keys(progressItems[0]).sort()).toEqual([
      'author',
      'duration',
      'lastWatchedAt',
      'progress',
      'resumeAt',
      'title',
      'videoId',
    ]);

    const subscriptionsFile = await readServerJson<Record<string, unknown>>(
      folder,
      SYNC_FILES.subscriptions,
    );
    expect(Object.keys(subscriptionsFile ?? {}).sort()).toEqual([
      'deleted',
      'items',
      'orderUpdatedAt',
      'updatedAt',
      'version',
    ]);
    expect(subscriptionsFile?.version).toBe(2);
    const subscriptionItems = (subscriptionsFile?.items ?? []) as Array<Record<string, unknown>>;
    expect(subscriptionItems.map((item) => item.channelId)).toEqual(['UC_B', 'UC_A']);
    expect(Object.keys(subscriptionItems[0]).sort()).toEqual([
      'addedAt',
      'channelId',
      'handle',
      'order',
      'title',
    ]);

    const settingsRaw = await rawRequest('GET', `${folder}/${SYNC_FILES.settings}`);
    const settingsFile = JSON.parse(settingsRaw.text) as Record<string, unknown>;
    expect(Object.keys(settingsFile).sort()).toEqual([
      'settings',
      'stamps',
      'updatedAt',
      'version',
    ]);
    expect(settingsFile.version).toBe(2);
    expect(Object.keys(settingsFile.settings as Record<string, unknown>).sort()).toEqual([
      'learningLang',
      'sourceLang',
      'targetLang',
    ]);
    expect(Object.keys(settingsFile.stamps as Record<string, unknown>).sort()).toEqual([
      'learningLang',
      'sourceLang',
      'targetLang',
    ]);
    expect(settingsRaw.text).not.toContain('password');
    expect(settingsRaw.text).not.toContain('theme');
    expect(settingsRaw.text).not.toContain('webdav');

    await deviceA.repos.favorites.remove('favA');
    expect((await serviceA.syncNow()).ok).toBe(true);
    expect((await serviceB.syncNow()).ok).toBe(true);
    const favoritesAfterDelete = await deviceB.repos.favorites.list();
    expect(
      favoritesAfterDelete.ok && favoritesAfterDelete.value.map((item) => item.videoId),
    ).toEqual(['favB']);
    const serverAfterDelete = await readServerJson<{
      items: Array<{ videoId: string }>;
      deleted: Record<string, number>;
    }>(folder, SYNC_FILES.favorites);
    expect(serverAfterDelete?.items.map((item) => item.videoId)).toEqual(['favB']);
    expect(serverAfterDelete?.deleted.favA).toBeGreaterThan(0);

    await deviceB.repos.favorites.toggle({
      videoId: 'favA',
      title: 'Fav A again',
      author: 'Author A',
      savedAt: 5000,
    });
    expect((await serviceB.syncNow()).ok).toBe(true);
    expect((await serviceA.syncNow()).ok).toBe(true);
    const favoritesAfterReadd = await deviceA.repos.favorites.list();
    expect(favoritesAfterReadd.ok && favoritesAfterReadd.value.map((item) => item.videoId)).toEqual(
      ['favA', 'favB'],
    );
    const serverAfterReadd = await readServerJson<{
      items: Array<{ videoId: string }>;
      deleted: Record<string, number>;
    }>(folder, SYNC_FILES.favorites);
    expect(serverAfterReadd?.items.map((item) => item.videoId)).toEqual(['favA', 'favB']);
    expect(serverAfterReadd?.deleted.favA).toBeUndefined();

    await deviceA.repos.history.remove(['histA']);
    expect((await serviceA.syncNow()).ok).toBe(true);
    expect((await serviceB.syncNow()).ok).toBe(true);
    const historyAfterDelete = await deviceB.repos.history.list();
    expect(
      historyAfterDelete.ok && historyAfterDelete.value.map((item) => item.videoId),
    ).not.toContain('histA');
    const progressAfterDelete = await readServerJson<{
      items: Array<{ videoId: string }>;
      deleted: Record<string, number>;
    }>(folder, SYNC_FILES.progress);
    expect(progressAfterDelete?.items.map((item) => item.videoId)).not.toContain('histA');
    expect(progressAfterDelete?.deleted.histA).toBeGreaterThan(0);
  });

  it('re-merges favorites on a real 412 conflict instead of overwriting the other device', async () => {
    const folder = nextFolder('conflict-favorites');
    const clock = createManualClock(1000);
    const device = createMemorySyncAdapter({ clock });
    await device.repos.favorites.replaceFromSync(
      [{ videoId: 'local1', title: 'Local 1', author: 'B', savedAt: 2000 }],
      {},
    );
    const base = makeTransport(folder);
    expect(await base.ensureFolder()).toEqual({ ok: true, value: undefined });
    await writeServerJson(folder, SYNC_FILES.favorites, {
      version: 2,
      updatedAt: 10,
      items: [{ videoId: 'remote1', title: 'Remote 1', author: 'A', savedAt: 10 }],
      deleted: {},
    });

    let injected = false;
    let favoritePuts = 0;
    const transport: SyncTransport = {
      ...base,
      async put(path, data, ifMatchEtag) {
        if (path === SYNC_FILES.favorites) favoritePuts += 1;
        if (!injected && path === SYNC_FILES.favorites) {
          injected = true;
          const current = await readServerJson<{ items: Array<Record<string, unknown>> }>(
            folder,
            path,
          );
          await writeServerJson(folder, path, {
            version: 2,
            updatedAt: 3000,
            items: [
              ...(current?.items ?? []),
              { videoId: 'remote2', title: 'Remote 2', author: 'C', savedAt: 3000 },
            ],
            deleted: {},
          });
        }
        return base.put(path, data, ifMatchEtag);
      },
    };

    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    expect(injected).toBe(true);
    expect(favoritePuts).toBe(2);
    const server = await readServerJson<{ items: Array<{ videoId: string }> }>(
      folder,
      SYNC_FILES.favorites,
    );
    expect(server?.items.map((item) => item.videoId)).toEqual(['remote2', 'local1', 'remote1']);
    const local = await device.repos.favorites.list();
    expect(local.ok && local.value.map((item) => item.videoId)).toEqual([
      'remote2',
      'local1',
      'remote1',
    ]);
  });

  it('re-merges settings field by field on a real 412 conflict', async () => {
    const folder = nextFolder('conflict-settings');
    const clock = createManualClock(2000);
    const device = createMemorySyncAdapter({
      clock,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 2000, targetLang: 1000, learningLang: 1000 },
      updatedAt: 2000,
    });
    const base = makeTransport(folder);
    expect(await base.ensureFolder()).toEqual({ ok: true, value: undefined });
    await writeServerJson(folder, SYNC_FILES.settings, {
      version: 2,
      updatedAt: 100,
      stamps: { sourceLang: 100, targetLang: 100, learningLang: 100 },
      settings: { sourceLang: 'auto', targetLang: 'zh-CN', learningLang: 'en' },
    });

    let injected = false;
    let settingsPuts = 0;
    const transport: SyncTransport = {
      ...base,
      async put(path, data, ifMatchEtag) {
        if (path === SYNC_FILES.settings) settingsPuts += 1;
        if (!injected && path === SYNC_FILES.settings) {
          injected = true;
          await writeServerJson(folder, path, {
            version: 2,
            updatedAt: 3000,
            stamps: { sourceLang: 100, targetLang: 3000, learningLang: 100 },
            settings: { sourceLang: 'auto', targetLang: 'ja', learningLang: 'en' },
          });
        }
        return base.put(path, data, ifMatchEtag);
      },
    };

    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    expect(injected).toBe(true);
    expect(settingsPuts).toBe(2);
    expect(device.getSettings().sourceLang).toBe('fr');
    expect(device.getSettings().targetLang).toBe('ja');
    expect(device.getStamps().targetLang).toBe(3000);
    const server = await readServerJson<{
      stamps: Record<string, number>;
      settings: Record<string, string>;
    }>(folder, SYNC_FILES.settings);
    expect(server?.settings).toEqual({
      sourceLang: 'fr',
      targetLang: 'ja',
      learningLang: 'en',
    });
    expect(server?.stamps).toEqual({ sourceLang: 2000, targetLang: 3000, learningLang: 1000 });
  });

  it('throttles progress uploads, flushes on demand and retries after failure', async () => {
    const folder = nextFolder('throttle');
    const clock = createManualClock(1000);
    const device = createMemorySyncAdapter({ clock });
    await device.repos.history.record(
      {
        videoId: 'v1',
        title: 'Video 1',
        author: 'A',
        progress: 0.4,
        resumeAt: 400,
        duration: 1000,
      },
      1000,
    );
    const base = makeTransport(folder);
    let failNextProgressPut = false;
    const transport: SyncTransport = {
      ...base,
      async put(path, data, ifMatchEtag) {
        if (path === SYNC_FILES.progress && failNextProgressPut) {
          failNextProgressPut = false;
          return err(AppError.network('simulated offline'));
        }
        return base.put(path, data, ifMatchEtag);
      },
    };
    const facade = createSyncFacade({
      transport,
      adapter: device.adapter,
      clock,
      isEnabled: () => true,
    });

    facade.markProgressDirty();
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
    expect(await readServerJson(folder, SYNC_FILES.progress)).toBeNull();

    clock.advance(PROGRESS_MIN_INTERVAL_MS);
    const first = await waitForServerFile<{ items: Array<{ videoId: string; resumeAt: number }> }>(
      folder,
      SYNC_FILES.progress,
    );
    expect(first).not.toBeNull();
    expect(first?.items[0]).toMatchObject({ videoId: 'v1', resumeAt: 400 });

    await device.repos.history.record(
      {
        videoId: 'v1',
        title: 'Video 1',
        author: 'A',
        progress: 0.7,
        resumeAt: 700,
        duration: 1000,
      },
      2000,
    );
    facade.markProgressDirty();
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
    const stillOld = await readServerJson<{ items: Array<{ resumeAt: number }> }>(
      folder,
      SYNC_FILES.progress,
    );
    expect(stillOld?.items[0].resumeAt).toBe(400);

    failNextProgressPut = true;
    const failed = await facade.flushProgressNow();
    expect(failed.ok).toBe(false);
    const retried = await facade.flushProgressNow();
    expect(retried.ok).toBe(true);
    const updated = await readServerJson<{ items: Array<{ resumeAt: number }> }>(
      folder,
      SYNC_FILES.progress,
    );
    expect(updated?.items[0].resumeAt).toBe(700);
    facade.dispose();
  });

  it('skips progress uploads when WebDAV sync is disabled', async () => {
    const folder = nextFolder('throttle-disabled');
    const clock = createManualClock(1000);
    const device = createMemorySyncAdapter({ clock });
    await device.repos.history.record(
      {
        videoId: 'v1',
        title: 'Video 1',
        author: 'A',
        progress: 0.4,
        resumeAt: 400,
        duration: 1000,
      },
      1000,
    );
    const facade = createSyncFacade({
      transport: makeTransport(folder),
      adapter: device.adapter,
      clock,
      isEnabled: () => false,
    });
    facade.markProgressDirty();
    expect(await facade.flushProgressNow()).toEqual({ ok: true, value: undefined });
    expect(await readServerJson(folder, SYNC_FILES.progress)).toBeNull();
    facade.dispose();
  });

  it('runs auto sync on the 10-minute interval and retries one minute after a failure', async () => {
    const folder = nextFolder('auto');
    const clock = createManualClock(10_000);
    const device = createMemorySyncAdapter({ clock });
    await device.repos.favorites.toggle({
      videoId: 'auto1',
      title: 'Auto 1',
      author: 'A',
      savedAt: 10_000,
    });
    const base = makeTransport(folder);
    let gets = 0;
    let failNextGet = false;
    const transport: SyncTransport = {
      ...base,
      async get(path) {
        gets += 1;
        if (failNextGet) {
          failNextGet = false;
          return err(AppError.network('simulated offline'));
        }
        return base.get(path);
      },
    };
    let enabled = true;
    const facade = createSyncFacade({
      transport,
      adapter: device.adapter,
      clock,
      isEnabled: () => enabled,
    });

    expect(await facade.maybeAutoSync()).toEqual({ ok: true, value: true });
    const getsAfterFirst = gets;
    expect(getsAfterFirst).toBeGreaterThan(0);
    expect(await facade.maybeAutoSync()).toEqual({ ok: true, value: false });
    expect(gets).toBe(getsAfterFirst);

    clock.advance(AUTO_SYNC_INTERVAL_MS);
    expect(await facade.maybeAutoSync()).toEqual({ ok: true, value: true });
    expect(gets).toBeGreaterThan(getsAfterFirst);

    failNextGet = true;
    clock.advance(AUTO_SYNC_INTERVAL_MS);
    const failed = await facade.maybeAutoSync();
    expect(failed.ok).toBe(false);
    const getsAfterFailure = gets;
    clock.advance(AUTO_SYNC_RETRY_INTERVAL_MS);
    expect(await facade.maybeAutoSync()).toEqual({ ok: true, value: true });
    expect(gets).toBeGreaterThan(getsAfterFailure);

    enabled = false;
    const getsBeforeDisabled = gets;
    clock.advance(AUTO_SYNC_INTERVAL_MS * 2);
    expect(await facade.maybeAutoSync()).toEqual({ ok: true, value: false });
    expect(gets).toBe(getsBeforeDisabled);
    facade.dispose();
  });

  it('merges settings field by field against a legacy v1 file on the real server', async () => {
    const folder = nextFolder('settings');
    await ensureRawFolder(folder);
    await writeServerJson(folder, SYNC_FILES.settings, fixture('legacy-settings-v1.json'));

    const clockA = createManualClock(200);
    const deviceA = createMemorySyncAdapter({
      clock: clockA,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 200, targetLang: 100, learningLang: 100 },
      updatedAt: 200,
    });
    const serviceA = createSyncService({
      transport: makeTransport(folder),
      adapter: deviceA.adapter,
      clock: clockA,
    });
    expect((await serviceA.syncNow()).ok).toBe(true);
    expect(deviceA.getSettings()).toMatchObject({
      sourceLang: 'fr',
      targetLang: 'ja',
      learningLang: 'en',
    });
    const afterA = await readServerJson<{
      version: number;
      updatedAt: number;
      stamps: Record<string, number>;
      settings: Record<string, string>;
    }>(folder, SYNC_FILES.settings);
    expect(afterA).toEqual(fixture('expected-settings-v1-merge.json'));
    const rawAfterA = await rawRequest('GET', `${folder}/${SYNC_FILES.settings}`);
    expect(rawAfterA.text).not.toContain('password');
    expect(rawAfterA.text).not.toContain('remote-secret');
    expect(rawAfterA.text).not.toContain('theme');

    const clockB = createManualClock(300);
    const deviceB = createMemorySyncAdapter({
      clock: clockB,
      settings: { sourceLang: 'de', targetLang: 'ja', learningLang: 'fr' },
      stamps: { sourceLang: 300, targetLang: 100, learningLang: 250 },
      updatedAt: 300,
    });
    const serviceB = createSyncService({
      transport: makeTransport(folder),
      adapter: deviceB.adapter,
      clock: clockB,
    });
    expect((await serviceB.syncNow()).ok).toBe(true);
    expect(deviceB.getSettings()).toMatchObject({
      sourceLang: 'de',
      targetLang: 'ja',
      learningLang: 'fr',
    });
    expect(deviceB.getStamps()).toEqual({ sourceLang: 300, targetLang: 150, learningLang: 250 });
    const afterB = await readServerJson<{
      updatedAt: number;
      stamps: Record<string, number>;
      settings: Record<string, string>;
    }>(folder, SYNC_FILES.settings);
    expect(afterB?.settings).toEqual({
      sourceLang: 'de',
      targetLang: 'ja',
      learningLang: 'fr',
    });
    expect(afterB?.stamps).toEqual({ sourceLang: 300, targetLang: 150, learningLang: 250 });
    expect(afterB?.updatedAt).toBe(300);

    expect((await serviceA.syncNow()).ok).toBe(true);
    expect(deviceA.getSettings()).toMatchObject({
      sourceLang: 'de',
      targetLang: 'ja',
      learningLang: 'fr',
    });
    expect(deviceA.getStamps()).toEqual({ sourceLang: 300, targetLang: 150, learningLang: 250 });
  });

  it('rejects corrupt remote JSON without overwriting it and keeps progress best-effort', async () => {
    const corruptFolder = nextFolder('corrupt');
    await ensureRawFolder(corruptFolder);
    await writeServerRaw(corruptFolder, SYNC_FILES.favorites, '{broken');
    const clock = createManualClock(1000);
    const device = createMemorySyncAdapter({ clock });
    await device.repos.favorites.toggle({
      videoId: 'local1',
      title: 'Local 1',
      author: 'A',
      savedAt: 1000,
    });
    const service = createSyncService({
      transport: makeTransport(corruptFolder),
      adapter: device.adapter,
      clock,
    });
    const failed = await service.syncNow();
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.code).toBe('webdav-json');
    const untouched = await rawRequest('GET', `${corruptFolder}/${SYNC_FILES.favorites}`);
    expect(untouched.status).toBe(200);
    expect(untouched.text).toBe('{broken');

    const progressFolder = nextFolder('corrupt-progress');
    await ensureRawFolder(progressFolder);
    await writeServerRaw(progressFolder, SYNC_FILES.progress, 'not json at all');
    const device2 = createMemorySyncAdapter({
      clock,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 1000, targetLang: 1000, learningLang: 1000 },
      updatedAt: 1000,
    });
    const service2 = createSyncService({
      transport: makeTransport(progressFolder),
      adapter: device2.adapter,
      clock,
    });
    const bestEffort = await service2.syncNow();
    expect(bestEffort.ok).toBe(true);
    if (bestEffort.ok) expect(bestEffort.value.progress).toBe(0);
    const settings = await readServerJson<{ settings: Record<string, string> }>(
      progressFolder,
      SYNC_FILES.settings,
    );
    expect(settings?.settings.sourceLang).toBe('fr');
  });

  it('keeps the six legacy WebDAV files byte-compatible with an old app account', async () => {
    const folder = nextFolder('legacy');
    await ensureRawFolder(folder);
    await writeServerJson(folder, SYNC_FILES.favorites, fixture('legacy-favorites.json'));
    await writeServerJson(folder, SYNC_FILES.sentences, fixture('legacy-sentences.json'));
    await writeServerJson(folder, SYNC_FILES.vocabulary, fixture('legacy-vocabulary.json'));
    await writeServerJson(folder, SYNC_FILES.subscriptions, fixture('legacy-subscriptions.json'));
    await writeServerJson(folder, SYNC_FILES.progress, fixture('legacy-progress.json'));
    await writeServerJson(folder, SYNC_FILES.settings, fixture('legacy-settings-v2.json'));

    const clock = createManualClock(9999);
    const device = createMemorySyncAdapter({
      clock,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 200, targetLang: 100, learningLang: 100 },
      updatedAt: 200,
      subscriptions: localSubscriptions,
      subscriptionOrderUpdatedAt: 5,
    });
    await device.repos.favorites.replaceFromSync(localFavorites, { vC: 500 });
    await device.repos.sentences.replaceFromSync(localSentences, {});
    await device.repos.vocabulary.replaceFromSync(localVocabulary, { 'w:cherry': 350 });
    await device.repos.history.replaceFromSync(localHistory, { v3: 1500 });

    const service = createSyncService({
      transport: makeTransport(folder),
      adapter: device.adapter,
      clock,
    });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toMatchObject({
        subscriptions: 3,
        favorites: 3,
        sentences: 3,
        vocabulary: 3,
        progress: 3,
        settingsUpdated: true,
        updatedAt: 9999,
      });
    }

    expect(await listFolder(folder)).toEqual([
      'favorites.json',
      'progress.json',
      'sentences.json',
      'settings.json',
      'subscriptions.json',
      'vocabulary.json',
    ]);
    const expectedFiles: Array<[string, string]> = [
      [SYNC_FILES.favorites, 'expected-favorites-merge.json'],
      [SYNC_FILES.sentences, 'expected-sentences-merge.json'],
      [SYNC_FILES.vocabulary, 'expected-vocabulary-merge.json'],
      [SYNC_FILES.subscriptions, 'expected-subscriptions-merge.json'],
      [SYNC_FILES.progress, 'expected-progress-merge.json'],
      [SYNC_FILES.settings, 'expected-settings-v2-merge.json'],
    ];
    for (const [file, expectedName] of expectedFiles) {
      const raw = await rawRequest('GET', `${folder}/${file}`);
      expect(raw.status).toBe(200);
      const expected = fixture<Record<string, unknown>>(expectedName);
      const parsed = JSON.parse(raw.text) as Record<string, unknown>;
      expect(parsed).toEqual(expected);
      // Same top-level and item key order as the legacy payload builders.
      // Tombstone maps are keyed by id and their order is not significant.
      expect(Object.keys(parsed)).toEqual(Object.keys(expected));
      const expectedItems = expected.items as Array<Record<string, unknown>> | undefined;
      const actualItems = (parsed.items ?? []) as Array<Record<string, unknown>>;
      if (expectedItems) {
        expect(actualItems).toHaveLength(expectedItems.length);
        actualItems.forEach((item, index) => {
          expect(Object.keys(item)).toEqual(Object.keys(expectedItems[index]));
        });
      }
    }
  });
});
