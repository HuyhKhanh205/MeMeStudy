import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useLayoutEffect, useState } from 'react';
import {
  FlatList,
  ImageBackground,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { XStack, YStack } from 'tamagui';
import { CircleButton, WoodLabel } from '../../components/game';
import Emoji from '../../components/Emoji';
import EmojiBadge from '../../components/EmojiBadge';
import { Animated, listEntering } from '../../components/motion';
import { useResponsive } from '../../hooks/useResponsive';
import type { UserStackParamList } from '../../navigation/types';
import {
  getRoundRank,
  getRuntimeAttempts,
  roundExamsOf,
  seasons,
  subscribeToStore,
  syncUserDataFromBackend,
  teacherAssignments,
  type ExamAttempt,
  type Season,
} from '../../services/mock/data';
import { colors, gameFonts, spacing } from '../../theme';

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  } catch {
    return iso;
  }
}

/** Một bài của vòng: lần làm chính thức (nếu có) + các lần ôn tập. */
interface RoundExamEntry {
  examId: number;
  examOrder: number;
  examTitle: string;
  official: ExamAttempt | null;
  practices: ExamAttempt[];
}

interface GroupedRound {
  kind: 'round';
  key: string;
  roundId: number;
  roundTitle: string;
  exams: RoundExamEntry[];
  /** Số bài chính thức của vòng (thường là 3) */
  totalExams: number;
  doneCount: number;
  roundScore: number;
  latestDate: string;
}

/** Một đề giáo viên giao: mọi lần làm (chính thức + ôn tập), mới nhất trước. */
interface AssignedGroup {
  kind: 'assigned';
  key: string;
  examId: number;
  examTitle: string;
  /** Đề giao trùng với một bài của vòng thi (vd "Bài 1 · Vòng 02") — bài đó vẫn tính điểm vòng */
  alsoRoundExam: string | null;
  attempts: ExamAttempt[];
  officialCount: number;
  /** Điểm cao nhất trong các lần chính thức đã công bố; null = chưa có điểm công bố */
  bestScore: number | null;
  hasComment: boolean;
  latestDate: string;
}

type HistoryItem = GroupedRound | AssignedGroup;
type HistoryTab = 'rounds' | 'assigned';

const timeOf = (iso: string) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
};
const isPracticeAttempt = (a: ExamAttempt) => a.mode === 'practice';

/** Nhóm bài làm của vòng thi (bỏ đề giáo viên giao) theo vòng → theo bài. */
function groupRounds(attempts: ExamAttempt[], seasonId: string): GroupedRound[] {
  const list = attempts
    .filter((a) => a.examOrder > 0 && a.seasonId === seasonId)
    .sort((x, y) => timeOf(x.submittedAt) - timeOf(y.submittedAt));
  const groups: GroupedRound[] = [];
  for (const a of list) {
    let g = groups.find((x) => x.roundId === a.roundId);
    if (!g) {
      g = {
        kind: 'round',
        key: `r-${a.roundId}`,
        roundId: a.roundId,
        roundTitle: a.roundTitle,
        exams: [],
        totalExams: roundExamsOf(a.roundId).length || 3,
        doneCount: 0,
        roundScore: 0,
        latestDate: a.submittedAt,
      };
      groups.push(g);
    }
    if (timeOf(a.submittedAt) > timeOf(g.latestDate)) g.latestDate = a.submittedAt;
    let e = g.exams.find((x) => x.examId === a.examId);
    if (!e) {
      e = {
        examId: a.examId,
        examOrder: a.examOrder,
        examTitle: a.examTitle,
        official: null,
        practices: [],
      };
      g.exams.push(e);
    }
    // Bài của vòng tính một lần chính thức — lần sớm nhất; các lần còn lại là ôn tập
    if (!isPracticeAttempt(a) && !e.official) e.official = a;
    else e.practices.push(a);
  }
  for (const g of groups) {
    g.exams.sort((x, y) => x.examOrder - y.examOrder);
    let done = 0;
    let total = 0;
    for (const e of g.exams) {
      if (!e.official) continue;
      done += 1;
      // Điểm vòng = cộng các bài chính thức đã công bố điểm
      if (!e.official.scoreHidden) total += e.official.score;
    }
    g.doneCount = done;
    g.roundScore = total;
  }
  return groups.sort((x, y) => x.roundId - y.roundId);
}

/**
 * Nhóm bài làm đề giáo viên giao theo từng đề (mọi đợt), đề làm gần nhất lên trước.
 * "Đề được giao" = đề giáo viên tạo (examOrder 0) + đề có trong danh sách giao của học sinh (trang chủ) —
 * kể cả khi thầy cô giao một bài của vòng thi (bài đó hiện ở cả hai tab).
 */
function groupAssigned(attempts: ExamAttempt[]): AssignedGroup[] {
  const assignedTitle = new Map(teacherAssignments.map((t) => [t.examId, t.title]));
  const groups: AssignedGroup[] = [];
  for (const a of attempts.filter((x) => x.examOrder === 0 || assignedTitle.has(x.examId))) {
    let g = groups.find((x) => x.examId === a.examId);
    if (!g) {
      g = {
        kind: 'assigned',
        key: `e-${a.examId}`,
        examId: a.examId,
        examTitle: assignedTitle.get(a.examId) ?? a.examTitle,
        alsoRoundExam:
          a.examOrder > 0 ? `Bài ${a.examOrder} · ${a.roundTitle.replace(/\s+—.*$/, '')}` : null,
        attempts: [],
        officialCount: 0,
        bestScore: null,
        hasComment: false,
        latestDate: a.submittedAt,
      };
      groups.push(g);
    }
    g.attempts.push(a);
    if (timeOf(a.submittedAt) > timeOf(g.latestDate)) g.latestDate = a.submittedAt;
  }
  for (const g of groups) {
    g.attempts.sort((x, y) => timeOf(y.submittedAt) - timeOf(x.submittedAt));
    const official = g.attempts.filter((a) => !isPracticeAttempt(a));
    g.officialCount = official.length;
    const shown = official.filter((a) => !a.scoreHidden).map((a) => a.score);
    g.bestScore = shown.length ? Math.max(...shown) : null;
    g.hasComment = g.attempts.some((a) => !!a.teacherComment);
  }
  return groups.sort((x, y) => timeOf(y.latestDate) - timeOf(x.latestDate));
}

/** "Lần 1", "Lần 2"… theo thứ tự thời gian (chỉ tính lần chính thức); lần ôn tập ghi "Ôn tập". */
function attemptLabel(g: AssignedGroup, a: ExamAttempt): string {
  if (isPracticeAttempt(a)) return 'Ôn tập';
  const official = g.attempts
    .filter((x) => !isPracticeAttempt(x))
    .sort((x, y) => timeOf(x.submittedAt) - timeOf(y.submittedAt));
  return `Lần ${official.findIndex((x) => x.id === a.id) + 1}`;
}

function attemptMeta(a: ExamAttempt): string {
  const result = a.scoreHidden
    ? `${a.totalQuestions} câu`
    : `Đúng ${a.correctCount}/${a.totalQuestions} câu`;
  return `${result} · ${formatDateTime(a.submittedAt)}`;
}

function ScoreTag({ attempt }: { attempt: ExamAttempt }) {
  const practice = isPracticeAttempt(attempt);
  return (
    <View style={[styles.examScoreTag, practice && styles.practiceScoreTag]}>
      <Text style={[styles.examScoreValue, practice && styles.practiceScoreValue]}>
        {attempt.scoreHidden ? 'Chờ công bố' : `${attempt.score}/100 đ`}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={practice ? '#16a34a' : '#1d4ed8'} />
    </View>
  );
}

function RoundCard({
  item,
  open,
  onToggle,
  onOpenAttempt,
}: {
  item: GroupedRound;
  open: boolean;
  onToggle: () => void;
  onOpenAttempt: (a: ExamAttempt) => void;
}) {
  const finished = item.doneCount >= item.totalExams;
  const good = finished && item.roundScore >= item.totalExams * 60;
  const rank = getRoundRank(item.roundScore);
  return (
    <View style={styles.roundCardBox}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.roundHeaderRow}
      >
        <EmojiBadge name={good ? 'trophy' : 'memo'} tone={good ? 'cream' : 'mint'} size={46} />
        <View style={styles.roundMainInfo}>
          <Text style={styles.roundTitle} numberOfLines={1}>
            {item.roundTitle}
          </Text>
          <Text style={styles.roundSub}>
            {item.doneCount}/{item.totalExams} bài · {formatDateTime(item.latestDate)}
          </Text>
        </View>
        <View style={styles.roundScoreCol}>
          <Text style={styles.roundScoreNumber}>{item.roundScore}</Text>
          <Text style={styles.roundScoreLabel}>/{item.totalExams * 100} điểm vòng</Text>
          {finished && item.totalExams === 3 && (
            <View style={[styles.rankTag, { backgroundColor: rank.color + '20' }]}>
              <Text style={[styles.rankTagText, { color: rank.color }]}>{rank.label}</Text>
            </View>
          )}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color="#64748b" />
      </Pressable>

      {open && (
        <View style={styles.examsList}>
          <View style={styles.divider} />
          <Text style={styles.examsSubTitle}>Điểm từng bài (bấm vào bài để xem lại):</Text>
          {item.exams.map((e) => {
            const main = e.official ?? e.practices[e.practices.length - 1];
            return (
              <Pressable
                key={e.examId}
                accessibilityRole="button"
                onPress={() => onOpenAttempt(main)}
                style={({ pressed }) => [styles.examRow, pressed && { backgroundColor: '#e2e8f0' }]}
              >
                <View style={styles.examLeft}>
                  <View style={styles.examOrderBadge}>
                    <Text style={styles.examOrderText}>{e.examOrder}</Text>
                  </View>
                  <View style={styles.examDetail}>
                    <Text style={styles.examTitle}>{e.examTitle}</Text>
                    <Text style={styles.examMeta}>
                      {e.official ? attemptMeta(e.official) : 'Chưa làm chính thức'}
                      {e.practices.length ? ` · ôn tập ${e.practices.length} lần` : ''}
                    </Text>
                  </View>
                </View>
                <ScoreTag attempt={main} />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

function AssignedCard({
  item,
  open,
  onToggle,
  onOpenAttempt,
}: {
  item: AssignedGroup;
  open: boolean;
  onToggle: () => void;
  onOpenAttempt: (a: ExamAttempt) => void;
}) {
  const practiceCount = item.attempts.length - item.officialCount;
  return (
    <View style={[styles.roundCardBox, styles.assignedCardBox]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.roundHeaderRow}
      >
        <EmojiBadge name="clipboard" tone="sky" size={46} />
        <View style={styles.roundMainInfo}>
          <Text style={styles.roundTitle} numberOfLines={2}>
            {item.examTitle}
          </Text>
          <Text style={styles.roundSub}>
            {item.officialCount} lần làm
            {practiceCount > 0 ? ` · ${practiceCount} lần ôn tập` : ''} ·{' '}
            {formatDateTime(item.latestDate)}
          </Text>
          {item.alsoRoundExam ? (
            <Text style={styles.roundSub}>🏆 Cũng là {item.alsoRoundExam} (tính điểm vòng)</Text>
          ) : null}
          {item.hasComment && (
            <View style={styles.commentHint}>
              <Ionicons name="chatbubble-ellipses" size={12} color="#7c3aed" />
              <Text style={styles.commentHintText}>Có nhận xét của thầy cô</Text>
            </View>
          )}
        </View>
        <View style={styles.roundScoreCol}>
          <Text style={[styles.roundScoreNumber, styles.assignedScoreNumber]}>
            {item.bestScore ?? '—'}
          </Text>
          <Text style={styles.roundScoreLabel}>
            {item.bestScore == null ? 'chờ công bố' : '/100 cao nhất'}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color="#64748b" />
      </Pressable>

      {open && (
        <View style={styles.examsList}>
          <View style={styles.divider} />
          <Text style={styles.examsSubTitle}>Các lần làm (bấm để xem lại):</Text>
          {item.attempts.map((a) => {
            const practice = isPracticeAttempt(a);
            return (
              <Pressable
                key={a.id}
                accessibilityRole="button"
                onPress={() => onOpenAttempt(a)}
                style={({ pressed }) => [styles.examRow, pressed && { backgroundColor: '#e2e8f0' }]}
              >
                <View style={styles.examLeft}>
                  <View style={[styles.attemptBadge, practice && styles.attemptBadgePractice]}>
                    <Text
                      style={[styles.attemptBadgeText, practice && styles.attemptBadgeTextPractice]}
                    >
                      {attemptLabel(item, a)}
                    </Text>
                  </View>
                  <View style={styles.examDetail}>
                    <Text style={styles.examMeta}>{attemptMeta(a)}</Text>
                    {a.teacherComment ? (
                      <Text style={styles.commentPreview} numberOfLines={2}>
                        💬 {a.teacherComment}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <ScoreTag attempt={a} />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const TYPE_TABS = [
  { value: 'rounds', label: 'Vòng thi', icon: 'trophy' },
  { value: 'assigned', label: 'Đề được giao', icon: 'document-text' },
] as const;

export default function HistoryScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<UserStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width, columns } = useResponsive();
  const maxContainerWidth = Math.min(width, 1140);
  const maxItemWidth =
    columns > 1
      ? Math.floor((maxContainerWidth - spacing.md * 2 - 12 * (columns - 1)) / columns)
      : undefined;

  const [tab, setTab] = useState<HistoryTab>('rounds');
  // null = đợt đang diễn ra (lấy theo dữ liệu máy chủ, không ghi cứng mã đợt)
  const [pickedSeasonId, setPickedSeasonId] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<ExamAttempt[]>(getRuntimeAttempts());
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  // Ẩn thanh header mặc định của Tab để hiển thị trọn vẹn nền trời của Home.png
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      void syncUserDataFromBackend();
      setAttempts([...getRuntimeAttempts()]);
      const unsub = subscribeToStore(() => {
        setAttempts([...getRuntimeAttempts()]);
      });
      return unsub;
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await syncUserDataFromBackend();
    setAttempts([...getRuntimeAttempts()]);
    setRefreshing(false);
  };

  const activeSeasonId = seasons.find((s) => s.status === 'ACTIVE')?.id ?? seasons[0]?.id ?? '';
  const selectedSeasonId = pickedSeasonId ?? activeSeasonId;
  const selectedSeason: Season | undefined =
    seasons.find((s) => s.id === selectedSeasonId) ?? seasons[0];

  const groupedRounds = groupRounds(attempts, selectedSeasonId);
  const assignedGroups = groupAssigned(attempts);
  const items: HistoryItem[] = tab === 'rounds' ? groupedRounds : assignedGroups;
  const counts: Record<HistoryTab, number> = {
    rounds: groupedRounds.length,
    assigned: assignedGroups.length,
  };

  const toggleExpand = (key: string, open: boolean) => {
    setExpanded((prev) => ({ ...prev, [key]: !open }));
  };

  // Mở màn hình xem lại kết quả bài thi (không chấm lại, không cho thi lại bài đã xong)
  const handleViewAttemptDetail = (attempt: ExamAttempt) => {
    (navigation.navigate as any)('Result', {
      result: {
        attemptId: attempt.id,
        roundId: attempt.roundId,
        roundTitle: attempt.roundTitle,
        examId: attempt.examId,
        examOrder: attempt.examOrder,
        mode: attempt.mode,
        score: attempt.score,
        correctCount: attempt.correctCount,
        totalQuestions: attempt.totalQuestions,
        submittedAt: attempt.submittedAt,
        scoreHidden: attempt.scoreHidden,
        reviewHidden: attempt.reviewHidden,
        scoreAvailableAt: attempt.scoreAvailableAt,
        reviewAvailableAt: attempt.reviewAvailableAt,
        teacherComment: attempt.teacherComment ?? null,
        review: attempt.review?.map((r) => ({
          questionId: r.questionId,
          correct: r.correct,
          choiceId: r.choiceId,
        })),
      },
      durationSeconds: attempt.durationSeconds,
      fromHistory: true,
    });
  };

  // Thống kê tab Vòng thi (thang 300) và tab Đề được giao (thang 100)
  const highestRoundScore = groupedRounds.length
    ? Math.max(...groupedRounds.map((g) => g.roundScore))
    : 0;
  const assignedBest = assignedGroups
    .map((g) => g.bestScore)
    .filter((x): x is number => x != null);
  const assignedAverage = assignedBest.length
    ? Math.round(assignedBest.reduce((a, b) => a + b, 0) / assignedBest.length)
    : null;

  return (
    <ImageBackground
      source={require('../../../assets/background/Home.png')}
      style={styles.container}
      resizeMode="cover"
    >
      <FlatList<HistoryItem>
        key={`history-${tab}-${columns}`}
        data={items}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.columnWrapper : undefined}
        keyExtractor={(item) => item.key}
        contentContainerStyle={[
          styles.list,
          {
            paddingTop: insets.top > 0 ? insets.top + 8 : 16,
            paddingBottom: insets.bottom > 0 ? insets.bottom + 24 : 36,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListHeaderComponent={
          <YStack gap={10} marginBottom={4}>
            {/* Thanh tiêu đề trên cùng */}
            <XStack justifyContent="space-between" alignItems="center">
              <WoodLabel text="Lịch sử bài thi" fontSize={18} />
              <CircleButton
                icon="home"
                accessibilityLabel="Về trang chủ"
                onPress={() => (navigation as any).navigate('Home')}
                tone="blue"
              />
            </XStack>

            {/* Chọn loại bài: vòng thi / đề giáo viên giao */}
            <View style={styles.typeTabsRow} accessibilityRole="tablist">
              {TYPE_TABS.map((t) => {
                const active = tab === t.value;
                return (
                  <Pressable
                    key={t.value}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => setTab(t.value)}
                    style={[styles.typeTab, active && styles.typeTabActive]}
                  >
                    <Ionicons name={t.icon} size={16} color={active ? '#ffffff' : '#1d4ed8'} />
                    <Text style={[styles.typeTabText, active && styles.typeTabTextActive]}>
                      {t.label}
                    </Text>
                    <View style={[styles.typeTabCount, active && styles.typeTabCountActive]}>
                      <Text style={styles.typeTabCountText}>{counts[t.value]}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {tab === 'rounds' ? (
              <>
                {/* Bộ lọc đợt thi (chỉ áp dụng cho vòng thi) */}
                <View style={styles.seasonTabsRow}>
                  {seasons.map((season) => {
                    const isSelected = season.id === selectedSeasonId;
                    const isArchived = season.status === 'ARCHIVED';
                    return (
                      <Pressable
                        key={season.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => setPickedSeasonId(season.id)}
                        style={[styles.seasonTab, isSelected && styles.seasonTabActive]}
                      >
                        <Text
                          style={[styles.seasonTabText, isSelected && styles.seasonTabTextActive]}
                        >
                          {season.name.replace('Đợt thi ', '')}
                        </Text>
                        <View
                          style={[
                            styles.seasonStatusTag,
                            isSelected ? styles.statusTagWhite : styles.statusTagGray,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusTagText,
                              isSelected
                                ? styles.statusTagTextSelected
                                : styles.statusTagTextDefault,
                            ]}
                          >
                            {isArchived ? 'Đã kết thúc' : 'Đang diễn ra'}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                {selectedSeason && (
                  <View style={styles.overviewBox}>
                    <View style={styles.overviewTop}>
                      <View style={styles.overviewTitleCol}>
                        <Text style={styles.overviewTitle}>{selectedSeason.name}</Text>
                        <Text style={styles.overviewDates}>
                          {selectedSeason.startDate} – {selectedSeason.endDate}
                        </Text>
                      </View>
                      {selectedSeason.status === 'ARCHIVED' && (
                        <View style={styles.archiveNoticeBadge}>
                          <Ionicons name="archive-outline" size={14} color="#64748b" />
                          <Text style={styles.archiveNoticeText}>Lưu trữ</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.overviewStatsRow}>
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Vòng đã tham gia</Text>
                        <Text style={styles.statValue}>{groupedRounds.length} vòng</Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Điểm vòng cao nhất</Text>
                        <Text style={styles.statValueHighlight}>{highestRoundScore}/300</Text>
                      </View>
                    </View>
                    {selectedSeason.status === 'ARCHIVED' && (
                      <Text style={styles.archiveHelp}>
                        Đợt thi này đã kết thúc. Bạn có thể bấm vào từng bài để xem lại chi tiết
                        bài làm.
                      </Text>
                    )}
                  </View>
                )}
              </>
            ) : (
              <View style={styles.overviewBox}>
                <View style={styles.overviewTitleCol}>
                  <Text style={styles.overviewTitle}>Đề kiểm tra thầy cô giao</Text>
                  <Text style={styles.overviewDates}>
                    Gồm mọi đợt thi · đề riêng của thầy cô không tính điểm vòng
                  </Text>
                </View>
                <View style={styles.overviewStatsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>Đề đã làm</Text>
                    <Text style={styles.statValue}>{assignedGroups.length} đề</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>Điểm trung bình</Text>
                    <Text style={styles.statValueHighlight}>
                      {assignedAverage == null ? '—' : `${assignedAverage}/100`}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            <View style={styles.listSectionHeader}>
              <Text style={styles.listSectionTitle}>
                {tab === 'rounds'
                  ? `Vòng đã thi (${groupedRounds.length}):`
                  : `Đề đã làm (${assignedGroups.length}):`}
              </Text>
            </View>
          </YStack>
        }
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Emoji name="owl" size={84} />
            <Text style={styles.emptyText}>
              {tab === 'rounds'
                ? 'Bạn chưa làm bài vòng thi nào trong đợt này.'
                : 'Bạn chưa làm đề nào thầy cô giao.'}
            </Text>
            <Text style={styles.emptySub}>
              {tab === 'rounds'
                ? 'Hãy bắt đầu tham gia các vòng thi để tích lũy điểm và huy hiệu nhé!'
                : 'Đề thầy cô giao hiện ở Trang chủ, mục “Đề kiểm tra giáo viên giao”.'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => (navigation as any).navigate(tab === 'rounds' ? 'RoundList' : 'Home')}
              style={styles.exploreBtn}
            >
              <Text style={styles.exploreBtnText}>
                {tab === 'rounds' ? 'Khám phá vòng thi ngay →' : 'Về Trang chủ →'}
              </Text>
            </Pressable>
          </View>
        }
        renderItem={({ item, index }) => {
          // Mặc định mở thẻ đầu tiên của mỗi tab
          const open = expanded[item.key] ?? index === 0;
          return (
            <Animated.View
              entering={listEntering(index)}
              style={[styles.gridItem, maxItemWidth != null && { maxWidth: maxItemWidth }]}
            >
              {item.kind === 'round' ? (
                <RoundCard
                  item={item}
                  open={open}
                  onToggle={() => toggleExpand(item.key, open)}
                  onOpenAttempt={handleViewAttemptDetail}
                />
              ) : (
                <AssignedCard
                  item={item}
                  open={open}
                  onToggle={() => toggleExpand(item.key, open)}
                  onOpenAttempt={handleViewAttemptDetail}
                />
              )}
            </Animated.View>
          );
        }}
      />
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#5CB4F8',
    width: '100%',
     height:"100%"
  },
  list: {
    paddingHorizontal: spacing.md,
    gap: 12,
    width: '100%',
    maxWidth: 1140,
    alignSelf: 'center',
  },
  columnWrapper: {
    gap: 12,
    alignItems: 'flex-start',
  },
  gridItem: {
    flex: 1,
  },
  headerArea: {
    gap: 10,
    marginBottom: 4,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  seasonTabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  seasonTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#bfdbfe',
    boxShadow: '0px 2px 0px 0px #93c5fd',
  },
  seasonTabActive: {
    backgroundColor: '#2563eb',
    borderColor: '#1d4ed8',
    boxShadow: '0px 2px 0px 0px #1e40af',
  },
  seasonTabText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
    color: '#334155',
  },
  seasonTabTextActive: {
    color: '#ffffff',
  },
  seasonStatusTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  statusTagWhite: {
    backgroundColor: '#ffffff',
  },
  statusTagGray: {
    backgroundColor: '#f1f5f9',
  },
  statusTagText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 10,
  },
  statusTagTextSelected: {
    color: '#1d4ed8',
  },
  statusTagTextDefault: {
    color: '#64748b',
  },
  overviewBox: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: '#bfdbfe',
    padding: spacing.md,
    gap: 10,
    boxShadow: '0px 4px 0px 0px #60a5fa',
  },
  overviewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  overviewTitleCol: {
    gap: 2,
  },
  overviewTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 17,
    color: '#1d4ed8',
  },
  overviewDates: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#64748b',
  },
  archiveNoticeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  archiveNoticeText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 11,
    color: '#64748b',
  },
  overviewStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    padding: 10,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#cbd5e1',
  },
  statLabel: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
  },
  statValue: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 15,
    color: '#1e293b',
  },
  statValueHighlight: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 15,
    color: '#16a34a',
  },
  archiveHelp: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
    fontStyle: 'italic',
  },
  listSectionHeader: {
    marginTop: 4,
  },
  listSectionTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
    color: '#ffffff',
    textShadowColor: '#1d4ed8',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 2,
  },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#bfdbfe',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 32,
    paddingHorizontal: 20,
    boxShadow: '0px 3px 0px 0px #60a5fa',
  },
  emptyText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 15,
    color: '#1e293b',
  },
  emptySub: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
  },
  exploreBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
    marginTop: 6,
  },
  exploreBtnText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 12,
    color: '#ffffff',
  },
  roundCardBox: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: '#bfdbfe',
    padding: spacing.md,
    gap: 8,
    boxShadow: '0px 4px 0px 0px #60a5fa',
  },
  roundHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roundMainInfo: {
    flex: 1,
    gap: 2,
  },
  roundTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 15,
    color: colors.text,
  },
  roundSub: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: colors.textMuted,
  },
  roundScoreCol: {
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  roundScoreNumber: {
    fontFamily: gameFonts.display,
    fontSize: 20,
    color: '#1d4ed8',
  },
  roundScoreLabel: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 9,
    color: colors.textMuted,
  },
  rankTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    marginTop: 2,
    alignItems: 'center',
  },
  rankTagText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 9,
  },
  examsList: {
    gap: 8,
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: '#e2e8f0',
    marginVertical: 4,
  },
  examsSubTitle: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
  },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    padding: 10,
  },
  examLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  examOrderBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#dbeafe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  examOrderText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 11,
    color: '#1d4ed8',
  },
  examDetail: {
    flex: 1,
    gap: 2,
  },
  examTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
    color: colors.text,
  },
  examMeta: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 10,
    color: colors.textMuted,
  },
  examScoreTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#eff6ff',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  examScoreValue: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 12,
    color: '#1d4ed8',
  },
  typeTabsRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.55)',
    padding: 4,
    borderRadius: 18,
  },
  typeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#ffffff',
  },
  typeTabActive: {
    backgroundColor: '#1d4ed8',
    boxShadow: '0px 2px 0px 0px #1e3a8a',
  },
  typeTabText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 14,
    color: '#1d4ed8',
  },
  typeTabTextActive: {
    color: '#ffffff',
  },
  typeTabCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    backgroundColor: '#dbeafe',
    alignItems: 'center',
  },
  typeTabCountActive: {
    backgroundColor: '#ffffff',
  },
  typeTabCountText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 11,
    color: '#1d4ed8',
  },
  assignedCardBox: {
    borderColor: '#c4b5fd',
    boxShadow: '0px 4px 0px 0px #a78bfa',
  },
  assignedScoreNumber: {
    color: '#7c3aed',
  },
  commentHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  commentHintText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#7c3aed',
  },
  commentPreview: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#6d28d9',
  },
  attemptBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#dbeafe',
  },
  attemptBadgePractice: {
    backgroundColor: '#dcfce7',
  },
  attemptBadgeText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 11,
    color: '#1d4ed8',
  },
  attemptBadgeTextPractice: {
    color: '#15803d',
  },
  practiceScoreTag: {
    backgroundColor: '#f0fdf4',
  },
  practiceScoreValue: {
    color: '#16a34a',
  },
});
