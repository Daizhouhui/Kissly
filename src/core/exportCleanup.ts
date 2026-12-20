export type RemoveFileAsync = (
  uri: string,
  options: { idempotent: boolean }
) => Promise<void>;

/**
 * 导出临时文件在分享完成后统一删除；删除失败不影响主流程。
 * 捕获异常，避免清理失败覆盖真实导出错误或阻断 finally。
 */
export async function cleanupTempExportFile(
  uri: string | null | undefined,
  removeFileAsync: RemoveFileAsync
): Promise<void> {
  if (!uri) return;
  try {
    await removeFileAsync(uri, { idempotent: true });
  } catch {
    // Ignore cleanup errors: the export already completed (or failed) on its own.
  }
}