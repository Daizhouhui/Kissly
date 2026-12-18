/** F-23：平板 / 横屏 / 折叠屏布局纯函数。 */

export type ResponsiveLayout = {
  /** 最短边 >= 600dp 视为平板/折叠屏展开态。 */
  isTablet: boolean;
  /** 宽屏列表使用双列。 */
  columns: 1 | 2;
  /** 内容区最大宽度，避免大屏文字被拉成一条线。 */
  contentMaxWidth: number;
  /** 字幕字号上限（大屏不无限放大）。 */
  subtitleScaleCap: number;
};

export function getResponsiveLayout(width: number, height: number): ResponsiveLayout {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const shortSide = Math.min(w, h);
  const isTablet = shortSide >= 600;
  const columns: 1 | 2 = w >= 720 ? 2 : 1;
  return {
    isTablet,
    columns,
    contentMaxWidth: columns === 2 ? 960 : 720,
    subtitleScaleCap: isTablet ? 1.25 : 1.45,
  };
}

export function clampSubtitleScale(scale: number, layout: ResponsiveLayout): number {
  const value = Number.isFinite(scale) ? scale : 1;
  return Math.max(0.8, Math.min(layout.subtitleScaleCap, value));
}