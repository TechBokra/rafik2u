import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { HOME_HADITH_AR } from '@rafiq/core';
import { getPage, juzOfAyahId } from '@rafiq/quran-text';
import { arNum } from './ui';
import { surahName } from './quran';
import { colors } from './theme';
import { QURAN_FONT } from './quran';

export type HomeLink = { id: string; label: string; icon: string; sub: string };
/** Top of the home screen (Omar, 0.7 review): the hadith, then one button per page of the app. */
export function HomeTop({ links, open, resume }: { links: readonly HomeLink[]; open: (id: string) => void; resume?: { page: number; openPage: (p: number) => void } }) {
  return <View style={{ gap: 12 }}>
    <View testID="home-hadith" accessible accessibilityLabel={`${HOME_HADITH_AR.text}، ${HOME_HADITH_AR.source}`}
      style={{ backgroundColor: colors.green, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 4 }}>
      <Text style={{ color: '#FFFFFF', fontFamily: QURAN_FONT, fontSize: 20, lineHeight: 36, textAlign: 'center' }}>{HOME_HADITH_AR.text}</Text>
      <Text style={{ color: colors.gold, fontSize: 12, textAlign: 'center' }}>{HOME_HADITH_AR.source}</Text>
    </View>
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
      {links.map(l => <Pressable key={l.id} testID={`home-link-${l.id}`} accessibilityRole="button" accessibilityLabel={l.label} onPress={() => open(l.id)}
        style={({ pressed }) => ({ flexBasis: '31%', flexGrow: 1, backgroundColor: pressed ? colors.greenSoft : colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center', gap: 2 })}>
        <Text style={{ fontSize: 20, color: colors.green }}>{l.icon}</Text>
        <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 14 }}>{l.label}</Text>
        <Text style={{ color: colors.muted, fontSize: 11, textAlign: 'center' }} numberOfLines={1}>{l.sub}</Text>
      </Pressable>)}
    </View>
    {resume && (() => { const a = getPage(resume.page)[0]; return <Pressable testID="home-resume" accessibilityRole="button" onPress={() => resume.openPage(resume.page)}
      style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FBF3DC', borderWidth: 1, borderColor: '#E8DCB5', borderRadius: 14, padding: 12 }}>
      <View style={{ gap: 2 }}><Text style={{ color: colors.goldDeep, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>استكمل القراءة</Text>
        <Text style={{ color: colors.ink, fontSize: 15, fontWeight: '700', textAlign: 'right' }}>سورة {surahName(a.surah)} · الجزء {arNum(juzOfAyahId(a.id))} · صفحة {arNum(resume.page)} من ٦٠٤</Text></View>
      <Text style={{ color: colors.green, fontWeight: '700' }}>افتح ←</Text>
    </Pressable>; })()}
  </View>;
}
