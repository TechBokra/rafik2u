import React from 'react';
import { maskAyahWords } from '@rafiq/core';
import { Text, View } from 'react-native';
import { getAyah, surahs, toDisplayText, withPauseMarks } from '@rafiq/quran-text';
import { colors } from './theme';
import { arNum } from './ui';

/** Bundled Amiri Quran (SIL OFL 1.1), embedded by the expo-font config plugin. */
export const QURAN_FONT = 'AmiriQuran-Regular';
export const surahName = (n: number) => surahs()[n - 1]?.name ?? '';

/**
 * Canonical text, shown unchanged except for the documented display-only mapping (toDisplayText).
 * `hidden` replaces the words with a neutral placeholder for self-recitation (nothing is altered).
 */
export function Passage({ surah, from, to, playing, hidden, size = 26, onAyahPress, hideLevel = 0, noNumbers }: {
  surah: number; from: number; to: number; playing?: { surah: number; ayah: number; kind?: 'ayah' | 'basmala' } | null; hidden?: boolean; size?: number; hideLevel?: number;
  /** Quizzes hide ayah numbers until the answer is shown (Omar, 0.7 review). */ noNumbers?: boolean;
  onAyahPress?: (ayah: number) => void;
}) {
  const items: { ayah: number; text: string }[] = [];
  for (let a = from; a <= to; a++) items.push({ ayah: a, text: getAyah(surah, a).text });
  const basmala = from === 1 && surah !== 1 && surah !== 9;
  return <View style={{ backgroundColor: '#FFFDF6', borderRadius: 16, borderWidth: 1, borderColor: '#E8DCB5', padding: 14 }}>
    {!hidden && !noNumbers && basmala && <Text style={{ fontFamily: QURAN_FONT, fontSize: size - 4, color: colors.green, textAlign: 'center', lineHeight: size * 1.9 }}>{toDisplayText(getAyah(1, 1).text)}</Text>}
    {hidden
      ? <Text testID="passage-hidden" style={{ textAlign: 'center', color: colors.muted, fontSize: 16, lineHeight: 28 }}>النص مخفي — تلُ من حفظك ﴿{arNum(from)}–{arNum(to)}﴾</Text>
      : <Text style={{ writingDirection: 'rtl', textAlign: 'center', fontSize: size, lineHeight: size * 2, color: '#1E2A24', fontFamily: QURAN_FONT }}>
        {items.map(x => {
          const on = playing && playing.kind !== 'basmala' && playing.surah === surah && playing.ayah === x.ayah;
          return <Text key={x.ayah} onPress={onAyahPress ? () => onAyahPress(x.ayah) : undefined} style={on ? { backgroundColor: '#F6EBCF', color: colors.green } : undefined}>
            {hideLevel > 0 ? maskAyahWords(x.text, hideLevel).map(w => w.hidden ? '﹏﹏' : toDisplayText(w.text)).join(' ') : toDisplayText(withPauseMarks(getAyah(surah, x.ayah)))}{noNumbers ? ' ۝ ' : <Text style={{ color: colors.goldDeep, fontSize: size * 0.62, fontFamily: undefined }}> ﴿{arNum(x.ayah)}﴾ </Text>}
          </Text>;
        })}
      </Text>}
  </View>;
}
