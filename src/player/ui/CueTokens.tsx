import { memo } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

import type { Cue } from '../../core/captions';
import { normalizeWord, vocabularyKey } from '../../core/learning';
import { cueKaraokeTokens, karaokeStates } from '../state/karaoke';
import { usePlayerTheme } from './themeContext';

export type CueTokensProps = {
  cue: Cue;
  currentTime: number;
  karaokeHighlight: boolean;
  vocabularyHighlight: boolean;
  vocabularyWords: ReadonlySet<string>;
  fontSize: number;
  color?: string;
  fontFamily?: string;
  fontWeight: TextStyle['fontWeight'];
  /** Color for the currently spoken token; defaults to the theme ink. */
  currentTokenColor?: string;
  style?: StyleProp<TextStyle>;
  maxFontSizeMultiplier?: number;
  /** 最大行数（视频上字幕防溢出）；省略模式随 RN 默认。 */
  numberOfLines?: number;
  ellipsizeMode?: 'head' | 'middle' | 'tail' | 'clip';
  onWordLongPress?: (word: string, cue: Cue) => void;
};

function CueTokensImpl(props: CueTokensProps) {
  const theme = usePlayerTheme();
  const tokens = cueKaraokeTokens(props.cue);
  const states = props.karaokeHighlight
    ? karaokeStates(tokens, props.currentTime)
    : tokens.map(() => 'future' as const);
  const base: TextStyle = {
    fontSize: props.fontSize,
    color: props.color ?? theme.colors.text,
    fontFamily: props.fontFamily,
    fontWeight: props.fontWeight,
  };
  return (
    <Text
      style={[base, props.style]}
      maxFontSizeMultiplier={props.maxFontSizeMultiplier ?? 1.6}
      numberOfLines={props.numberOfLines}
      ellipsizeMode={props.ellipsizeMode}
      testID="cue-tokens"
    >
      {tokens.map((token, index) => {
        const state = states[index] ?? 'future';
        const isVocab =
          props.vocabularyHighlight &&
          token.isWord &&
          props.vocabularyWords.has(vocabularyKey(normalizeWord(token.text)));
        const tokenStyle: TextStyle = {
          ...(props.karaokeHighlight && token.isWord && state === 'past' ? { opacity: 0.6 } : null),
          ...(props.karaokeHighlight && token.isWord && state === 'current'
            ? { color: props.currentTokenColor ?? theme.colors.text }
            : null),
          ...(isVocab
            ? {
                textDecorationLine: 'underline' as const,
                textDecorationColor: theme.colors.ai,
              }
            : null),
        };
        const wordPress =
          token.isWord && props.onWordLongPress
            ? () => props.onWordLongPress?.(token.text, props.cue)
            : undefined;
        const wordLabel = token.text.trim();
        return (
          <Text
            key={`${index}-${token.text}`}
            style={tokenStyle}
            onLongPress={wordPress}
            suppressHighlighting={wordPress != null}
            accessibilityRole={wordPress != null ? 'button' : undefined}
            accessibilityLabel={
              wordPress != null && wordLabel ? `${wordLabel} · ${props.cue.text}` : undefined
            }
          >
            {token.text}
          </Text>
        );
      })}
    </Text>
  );
}

export const CueTokens = memo(CueTokensImpl);
