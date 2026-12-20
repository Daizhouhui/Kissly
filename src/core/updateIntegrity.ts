import * as FileSystem from 'expo-file-system/legacy';

import { tr } from './i18n';
import { createSha256, decodeBase64ToBytes, normalizeSha256 } from './sha256';

export type FileHashOptions = {
  /** 每次读取的字节数；必须是 3 的倍数以对齐 Base64。 */
  chunkSize?: number;
  /** 0..1 的校验进度。 */
  onProgress?: (fraction: number) => void;
};

/**
 * 分片读取文件并流式计算 SHA-256。按块让出事件循环，避免校验大 APK 时卡死 UI。
 */
export async function computeFileSha256(
  uri: string,
  options: FileHashOptions = {}
): Promise<string> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) throw new Error(tr('安装包文件不存在，请重新下载'));
  const rawSize = Number((info as { size?: unknown }).size);
  const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0;
  const digest = createSha256();
  if (size <= 0) {
    options.onProgress?.(1);
    return digest.digestHex();
  }

  const requested = Math.max(3, Math.floor((options.chunkSize ?? 512 * 1024) / 3) * 3);
  const chunkSize = Math.min(requested, Math.max(3, Math.ceil(size / 3) * 3));
  let position = 0;
  while (position < size) {
    const length = Math.min(chunkSize, size - position);
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      position,
      length,
    });
    const bytes = decodeBase64ToBytes(base64);
    if (!bytes.length && length > 0) {
      throw new Error(tr('读取安装包失败，请重新下载'));
    }
    digest.update(bytes);
    position += length;
    options.onProgress?.(Math.min(1, position / size));
    // 让出事件循环，让进度文本有机会刷新。
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  options.onProgress?.(1);
  return digest.digestHex();
}

/**
 * 校验已下载文件的 SHA256，不一致时抛出带中文说明的错误（由调用方删除损坏文件）。
 */
export async function verifyFileSha256(
  uri: string,
  expected: string,
  options: FileHashOptions = {}
): Promise<string> {
  const normalized = normalizeSha256(expected);
  if (!normalized) throw new Error(tr('当前版本未提供有效的 SHA256 校验值'));
  const actual = await computeFileSha256(uri, options);
  if (actual !== normalized) {
    throw new Error(
      tr('安装包 SHA256 校验失败（期望 {expected}…，实际 {actual}…），文件可能损坏或被篡改', {
        expected: normalized.slice(0, 12),
        actual: actual.slice(0, 12),
      })
    );
  }
  return actual;
}