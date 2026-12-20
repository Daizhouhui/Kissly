// 字幕加载/翻译状态机：UI 判断只依赖状态码，不再对已翻译的展示文案做中文正则匹配。
// 这样界面语言切换为 English / 繁體中文后，骨架屏、错误标签与 toast 仍能正确工作。

export type CaptionStatusCode =
  | 'idle'
  | 'loading'
  | 'translating'
  | 'noCaption'
  | 'readFailed'
  | 'reloadFailed'
  | 'translateFailed'
  | 'partialFailed';

export type CaptionStatusState = {
  code: CaptionStatusCode;
  /** 供界面/日志展示的文案，已由调用方通过 tr() 翻译 */
  text: string;
};

export type CaptionErrorKind = 'none' | 'noCaption' | 'failed';

export type CaptionToastKind =
  | 'none'
  | 'noCaption'
  | 'readFailed'
  | 'partialFailed'
  | 'translateFailed';

export function makeCaptionStatus(
  code: CaptionStatusCode,
  text = ''
): CaptionStatusState {
  return { code, text };
}

/** 字幕正在加载或翻译（对应旧逻辑的 /^正在/）。 */
export function isCaptionBusy(code: CaptionStatusCode): boolean {
  return code === 'loading' || code === 'translating';
}

/** 顶部错误标签的分类：无字幕 / 翻译（读取）失败 / 无。 */
export function captionErrorKind(code: CaptionStatusCode): CaptionErrorKind {
  if (code === 'noCaption') return 'noCaption';
  if (
    code === 'readFailed' ||
    code === 'reloadFailed' ||
    code === 'translateFailed' ||
    code === 'partialFailed'
  ) {
    return 'failed';
  }
  return 'none';
}

/** 翻译失败时不再显示“翻译中”占位。 */
export function hidesTranslationPlaceholder(code: CaptionStatusCode): boolean {
  return code === 'translateFailed' || code === 'partialFailed';
}

/** 状态变化时需要弹出的 toast 类型（实际文案与 tone 由 UI 层映射）。 */
export function captionToastKind(code: CaptionStatusCode): CaptionToastKind {
  switch (code) {
    case 'noCaption':
      return 'noCaption';
    case 'readFailed':
    case 'reloadFailed':
      return 'readFailed';
    case 'partialFailed':
      return 'partialFailed';
    case 'translateFailed':
      return 'translateFailed';
    default:
      return 'none';
  }
}