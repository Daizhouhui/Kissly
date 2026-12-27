import type { OpenAiProfile, Settings } from '../settings';

export const DEFAULT_OPENAI_PROFILE_ID = 'default';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * OpenAI-compatible endpoints carry the API key, so only https:// is allowed;
 * loopback http is exempt for local proxy debugging. An empty value means the
 * default endpoint and returns null. A non-null return is a displayable error.
 */
export function openaiBaseUrlError(value: string): string | null {
  const normalized = String(value ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (!normalized) return null;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return 'Base URL is invalid; enter a full address starting with https://';
  }
  if (parsed.protocol === 'https:') return null;
  if (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)) return null;
  if (parsed.protocol === 'http:') {
    return 'Base URL must use https:// (plain http exposes the API key; only local loopback is exempt)';
  }
  return 'Base URL must use https://';
}

function safeId(value: unknown, index: number): string {
  const raw =
    typeof value === 'string'
      ? value
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
      : '';
  return raw || `openai-profile-${index + 1}`;
}

function cleanProfile(value: unknown, index: number): OpenAiProfile {
  const raw =
    value && typeof value === 'object'
      ? (value as Partial<OpenAiProfile>)
      : ({} as Partial<OpenAiProfile>);
  const baseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl.trim() : DEFAULT_OPENAI_BASE_URL;
  const model = typeof raw.model === 'string' ? raw.model.trim() : DEFAULT_OPENAI_MODEL;
  const name =
    typeof raw.name === 'string'
      ? raw.name.trim()
      : index === 0
        ? 'OpenAI Compatible'
        : `OpenAI Compatible ${index + 1}`;
  return {
    id: safeId(raw.id, index),
    name,
    baseUrl,
    model,
  };
}

/**
 * Profiles are the single source of truth for OpenAI-compatible endpoints.
 * A missing or malformed list is rebuilt with one default profile so the
 * settings editor always has a usable entry.
 */
export function normalizeOpenAiProfiles(value: unknown): OpenAiProfile[] {
  const source = Array.isArray(value)
    ? value.filter((item) => item && typeof item === 'object')
    : [];
  const profiles = source.map((item, index) => cleanProfile(item, index));
  if (!profiles.length) {
    return [
      {
        id: DEFAULT_OPENAI_PROFILE_ID,
        name: 'OpenAI Compatible',
        baseUrl: DEFAULT_OPENAI_BASE_URL,
        model: DEFAULT_OPENAI_MODEL,
      },
    ];
  }

  const used = new Set<string>();
  for (const profile of profiles) {
    let id = profile.id;
    let suffix = 2;
    while (used.has(id)) {
      id = `${profile.id}-${suffix}`;
      suffix += 1;
    }
    profile.id = id;
    used.add(id);
  }
  return profiles;
}

export function normalizeOpenAiProfileId(value: unknown, profiles: OpenAiProfile[]): string {
  if (typeof value === 'string' && profiles.some((profile) => profile.id === value)) {
    return value;
  }
  return profiles[0]?.id ?? DEFAULT_OPENAI_PROFILE_ID;
}

export function activeOpenAiProfile(
  settings: Pick<Settings, 'openaiProfiles' | 'openaiProfileId'>,
): OpenAiProfile {
  return (
    settings.openaiProfiles.find((profile) => profile.id === settings.openaiProfileId) ??
    settings.openaiProfiles[0] ?? {
      id: DEFAULT_OPENAI_PROFILE_ID,
      name: 'OpenAI Compatible',
      baseUrl: DEFAULT_OPENAI_BASE_URL,
      model: DEFAULT_OPENAI_MODEL,
    }
  );
}

export function newOpenAiProfile(index: number, now = Date.now()): OpenAiProfile {
  const stamp = now.toString(36);
  return {
    id: `openai-${stamp}-${index}`,
    name: `OpenAI Compatible ${index + 1}`,
    baseUrl: DEFAULT_OPENAI_BASE_URL,
    model: DEFAULT_OPENAI_MODEL,
  };
}
