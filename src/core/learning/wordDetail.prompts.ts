/**
 * Pure prompt construction for AI word detail.
 *
 * Kept standalone so the prompt wording (instruction copy, four-section
 * contract, line/word limits) lives apart from the cache/port orchestration.
 * Per the Q7 closure contract §3.3, this AI-prompt module is held in a
 * standalone module pending a later CJK-rule exemption decision; the returned
 * structure (four sections, row/word constraints) must not regress.
 */

import { normalizeWord } from './vocabulary';

/**
 * System prompt for the word-detail completion. The target language is
 * interpolated; zh-CN keeps the legacy self-name, every other language keeps
 * its code verbatim.
 */
export function buildWordDetailSystemPrompt(targetLang = 'zh-CN'): string {
  return [
    `你是英语词汇老师。请用${targetLang === 'zh-CN' ? '简体中文' : targetLang}讲解用户给出的英文单词在当前句子中的含义。`,
    '固定输出四段，每段一行或短列表：',
    '1. 词根词缀（没有就写“无明确词根”）',
    '2. 常见搭配（3 个）',
    '3. 例句（2 个英文例句，各附中文翻译）',
    '4. 记忆提示（一句话）',
    '不要输出 Markdown 代码块，不要复述用户输入，控制在 220 字以内。',
  ].join('\n');
}

/** Structured user prompt; the JSON shape is part of the AI contract. */
export function buildWordDetailUserPrompt(word: string, sentence: string, meaning: string): string {
  return JSON.stringify({
    word: normalizeWord(word),
    sentence: sentence ?? '',
    meaning: meaning ?? '',
  });
}
