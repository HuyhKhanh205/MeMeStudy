import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Emoji from '../../components/Emoji';
import ErrorView from '../../components/ErrorView';
import LoadingView from '../../components/LoadingView';
import { Animated, listEntering } from '../../components/motion';
import type { UserStackParamList } from '../../navigation/types';
import { queryErrorMessage, useGetLeaderboardQuery } from '../../store/api';
import { gameFonts, spacing } from '../../theme';
import type { LeaderboardEntry } from '../../types';

type Props = NativeStackScreenProps<UserStackParamList, 'Leaderboard'>;

const MEDALS = ['🥇', '🥈', '🥉'];

function Toggle<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.toggle} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.toggleItem, on && styles.toggleOn]}
          >
            <Text style={[styles.toggleText, on && styles.toggleTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EntryRow({ e, index }: { e: LeaderboardEntry; index: number }) {
  return (
    <Animated.View
      entering={listEntering(index)}
      style={[styles.row, e.isMe && styles.rowMe]}
      accessible
      accessibilityLabel={`Hạng ${e.rank}: ${e.fullName}${e.isMe ? ' (em)' : ''}, ${e.xp} XP`}
    >
      <Text style={styles.rank}>{e.rank <= 3 ? MEDALS[e.rank - 1] : e.rank}</Text>
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {e.fullName}
          {e.isMe ? ' (em)' : ''}
        </Text>
        {e.className ? <Text style={styles.cls}>{e.className}</Text> : null}
      </View>
      <Text style={styles.xp}>{e.xp} XP</Text>
    </Animated.View>
  );
}

/** Bảng xếp hạng XP: bạn cùng lớp hoặc cả trường, tuần này hoặc từ trước tới nay. */
export default function LeaderboardScreen(_props: Props) {
  const insets = useSafeAreaInsets();
  const [scope, setScope] = useState<'class' | 'all'>('class');
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const { data, error, isLoading, isFetching, refetch } = useGetLeaderboardQuery({ scope, period });

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
    >
      <View style={styles.header}>
        <Emoji name="trophy" size={64} />
        <Text style={styles.title}>Bảng xếp hạng</Text>
        <Text style={styles.muted}>Mỗi câu đúng +10 XP (ôn tập +2, ôn lỗi sai +3).</Text>
      </View>

      <Toggle
        value={scope}
        onChange={setScope}
        options={[
          { value: 'class', label: 'Lớp em' },
          { value: 'all', label: 'Cả trường' },
        ]}
      />
      <Toggle
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week', label: '7 ngày qua' },
          { value: 'all', label: 'Từ trước tới nay' },
        ]}
      />

      {isLoading || (isFetching && !data) ? <LoadingView message="Đang xếp hạng…" /> : null}
      {error && !data ? (
        <ErrorView message={queryErrorMessage(error) ?? 'Không tải được.'} onRetry={refetch} />
      ) : null}

      {data ? (
        <>
          {data.noClass && scope === 'class' ? (
            <Text style={styles.note}>
              Em chưa vào lớp nào nên đang xem cả trường. Nhập mã lớp ở tab Cá nhân nhé!
            </Text>
          ) : null}
          {data.me ? (
            <View style={styles.meCard}>
              <Text style={styles.meText}>
                Em đang hạng {data.me.rank}/{data.total} với {data.me.xp} XP
              </Text>
            </View>
          ) : null}
          <View style={styles.list}>
            {data.entries.map((e, i) => (
              <EntryRow key={e.userId} e={e} index={i} />
            ))}
            {data.entries.length === 0 ? <Text style={styles.muted}>Chưa có ai.</Text> : null}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fffbeb' },
  content: {
    padding: spacing.md,
    gap: 12,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  header: { alignItems: 'center', gap: 4 },
  title: { fontFamily: gameFonts.display, fontSize: 24, color: '#92400e' },
  muted: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 13,
    color: '#78716c',
    textAlign: 'center',
  },
  note: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 13,
    color: '#b45309',
    textAlign: 'center',
  },
  toggle: {
    flexDirection: 'row',
    backgroundColor: '#fef3c7',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  toggleItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  toggleOn: {
    backgroundColor: '#ffffff',
    boxShadow: '0px 2px 0px 0px #fbbf24',
  },
  toggleText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 14,
    color: '#a16207',
  },
  toggleTextOn: { color: '#92400e' },
  meCard: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#fde68a',
    alignItems: 'center',
  },
  meText: { fontFamily: gameFonts.bodyBold, fontSize: 15, color: '#78350f' },
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#fde68a',
  },
  rowMe: { borderColor: '#f59e0b', backgroundColor: '#fffbeb' },
  rank: {
    width: 32,
    textAlign: 'center',
    fontFamily: gameFonts.display,
    fontSize: 18,
    color: '#92400e',
  },
  flex: { flex: 1 },
  name: { fontFamily: gameFonts.bodyBold, fontSize: 15, color: '#1c1917' },
  cls: { fontFamily: gameFonts.bodyBold, fontSize: 12, color: '#a8a29e' },
  xp: { fontFamily: gameFonts.display, fontSize: 16, color: '#d97706' },
});
