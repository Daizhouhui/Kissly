import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { computeLearningStats } from '../src/core/learningStats';
import { useAppStore } from '../src/core/store';
import { CONTINUOUS_CORNER, RADIUS } from '../src/tokens';
import { Card, NavHeader, SectionTitle } from '../src/ui/components';
import { useAppTheme } from '../src/ui/theme';

export default function LearningStatsScreen() {
  const theme = useAppTheme();
  const history = useAppStore((state) => state.history);
  const vocabulary = useAppStore((state) => state.vocabulary);
  const sentenceFavorites = useAppStore((state) => state.sentenceFavorites);

  const stats = useMemo(
    () =>
      computeLearningStats({
        history,
        vocabulary,
        sentenceFavorites: sentenceFavorites ?? [],
      }),
    [history, vocabulary, sentenceFavorites]
  );

  const maxDaily = Math.max(1, ...stats.daily.map((item) => item.count));
  const minutes = Math.round(stats.weeklyWatchSeconds / 60);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title="学习统计" subtitle="近 7 天学习记录与连续学习天数" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
        <Card style={{ padding: 20, alignItems: 'center' }}>
          <View style={[styles.streakRing, { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary }]}>
            <Text style={{ color: theme.colors.primary, fontSize: 34, fontWeight: '900' }}>
              {stats.streakDays}
            </Text>
            <Text style={{ color: theme.colors.primary, fontSize: 11, fontWeight: '700' }}>连续天数</Text>
          </View>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, marginTop: 12, textAlign: 'center' }}>
            收藏生词、收藏句子或观看视频都会计入当天学习
          </Text>
        </Card>

        <View style={styles.grid}>
          <StatCard label="今日新词" value={`${stats.todayWords}`} icon="book-outline" />
          <StatCard label="今日句收藏" value={`${stats.todaySentences}`} icon="chatbubble-ellipses-outline" />
          <StatCard label="本周观看" value={`${minutes} 分钟`} icon="time-outline" />
          <StatCard label="本周新词" value={`${stats.weeklyWords}`} icon="sparkles-outline" />
        </View>

        <SectionTitle title="近 7 天学习活跃度" />
        <Card style={{ padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 130 }}>
            {stats.daily.map((item) => {
              const height = Math.max(6, Math.round((item.count / maxDaily) * 96));
              return (
                <View key={item.dayKey} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: theme.colors.textTertiary, fontSize: 10 }}>{item.count}</Text>
                  <View
                    style={{
                      width: 18,
                      height,
                      borderRadius: 6,
                      backgroundColor: item.count > 0 ? theme.colors.primary : theme.colors.surfaceAlt,
                    }}
                  />
                  <Text style={{ color: theme.colors.textSecondary, fontSize: 11 }}>周{item.label}</Text>
                </View>
              );
            })}
          </View>
        </Card>

        <SectionTitle title="累计" />
        <Card style={{ padding: 4 }}>
          <RowLine label="生词本总数" value={`${stats.totalWords} 个`} />
          <RowLine label="句收藏总数" value={`${stats.totalSentences} 条`} last />
        </Card>
      </ScrollView>
    </View>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: any;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ width: '48%' }}>
      <Card style={{ padding: 14 }}>
        <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
          <Ionicons name={icon} size={19} color={theme.colors.primary} />
        </View>
        <Text style={{ color: theme.colors.text, fontSize: 21, fontWeight: '900', marginTop: 10 }}>{value}</Text>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, marginTop: 2 }}>{label}</Text>
      </Card>
    </View>
  );
}

function RowLine({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 14,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <Text style={{ color: theme.colors.text, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  streakRing: {
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});