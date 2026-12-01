import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useLayoutEffect, useState } from 'react';
import {
  ImageBackground,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { YStack } from 'tamagui';
import Emoji from '../../components/Emoji';
import type { EmojiName } from '../../components/emojiAssets';
import { GameButton, WoodLabel } from '../../components/game';
import { Animated, listEntering } from '../../components/motion';
import AssignmentCard from '../../components/Home/AssignmentCard';
import CurrentSeason from '../../components/Home/CurrentSeason';
import LearningProgress from '../../components/Home/LearningProgress';
import PracticeCard from '../../components/Home/PracticeCard';
import StudentHeader from '../../components/Home/StudentHeader';
import { useAuth } from '../../hooks/useAuth';
import { useResponsive } from '../../hooks/useResponsive';
import { queryErrorMessage, useGetPracticeCatalogQuery } from '../../store/api';
import type { PracticeSub, PracticeTopic } from '../../types';
import type { UserStackParamList, UserTabParamList } from '../../navigation/types';
import {
  getRuntimeAttempts,
  learningProgress,
  mockRounds,
  practiceCategories,
  seasons,
  studentInfo,
  subscribeToStore,
  syncUserDataFromBackend,
  teacherAssignments,
  type ExamAttempt,
  type PracticeCategory,
  type SeasonRound,
  type TeacherAssignment,
} from '../../services/mock/data';
import { gameFonts, spacing } from '../../theme';
import { showAlert } from '../../utils/confirm';

type Props = CompositeScreenProps<
  BottomTabScreenProps<UserTabParamList, 'Home'>,
  NativeStackScreenProps<UserStackParamList>
>;

export default function HomeScreen({ navigation }: Props) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { isLandscape, isTablet } = useResponsive();
  const [attempts, setAttempts] = useState<ExamAttempt[]>(getRuntimeAttempts());
  const [topicModalVisible, setTopicModalVisible] = useState(false);
  // Đang chọn chủ đề con: Từ vựng (theo chủ đề) / Ngữ pháp (theo thì)
  const [topicKind, setTopicKind] = useState<'vocab' | 'grammar' | null>(null);
  const catalogQuery = useGetPracticeCatalogQuery(undefined, {
    skip: !topicModalVisible,
    refetchOnMountOrArgChange: true,
  });

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // Cập nhật lại khi màn hình được focus hoặc có thay đổi trong store
  useFocusEffect(
    useCallback(() => {
      void syncUserDataFromBackend();
      setAttempts([...getRuntimeAttempts()]);
      const unsubscribe = subscribeToStore(() => {
        setAttempts([...getRuntimeAttempts()]);
      });
      return unsubscribe;
    }, []),
  );

  // Chỉ lấy đợt thi hiện tại (ACTIVE)
  const activeSeason = seasons.find((s) => s.status === 'ACTIVE') ?? seasons[0];
  const activeRounds = mockRounds.filter((r) => r.seasonId === activeSeason.id);

  // Đồng bộ trạng thái đề giáo viên giao với dữ liệu làm bài thực tế của user đang đăng nhập
  // + cài đặt đề của giáo viên (giờ mở/đóng, số lần làm, đã công bố điểm chưa)
  const syncedAssignments: TeacherAssignment[] = teacherAssignments.map((item) => {
    const official = attempts.filter(
      (a) =>
        a.roundId === item.roundId && a.examId === item.examId && (a.mode ?? 'exam') !== 'practice',
    );
    const foundAttempt = official[0];
    return {
      ...item,
      isCompleted: Boolean(foundAttempt),
      score: foundAttempt?.score,
      scoreHidden: foundAttempt?.scoreHidden,
      attemptsUsed: Math.max(item.attemptsUsed ?? 0, official.length),
    };
  });

  // Tính tiến độ học tập động theo đúng số bài user hiện tại đã làm trong đợt đang mở (3 vòng x 3 bài = 9 bài)
  // examOrder = 0 là đề giáo viên giao, không thuộc 9 bài của đợt thi
  const activeCompletedExams = attempts.filter(
    (a) => a.seasonId === activeSeason.id && a.examOrder !== 0,
  ).length;
  const completedLessonsCount = activeCompletedExams;
  const totalLessonsCount = activeRounds.length * 3 || 9;

  // Xử lý khi bấm vào một vòng thi
  const handleSelectRound = (round: SeasonRound) => {
    if (round.status === 'LOCKED') {
      void showAlert(
        'Vòng này chưa mở',
        'Vòng này đang tạm khóa. Bạn hãy hoàn thành các bài thi đang mở nhé!',
      );
      return;
    }
    (navigation.navigate as any)('RoundList', { focusRoundId: round.id });
  };

  // Bắt đầu làm bài kiểm tra giáo viên giao
  const handleStartAssignment = (item: TeacherAssignment) => {
    const round = mockRounds.find((r) => r.id === item.roundId);
    (navigation.navigate as any)('Exam', {
      roundId: item.roundId,
      roundTitle: round?.title || 'Vòng 02 — Khám phá',
      examId: item.examId,
      mode: 'exam',
    });
  };

  // Xem kết quả đề giáo viên giao đã làm
  const handleViewAssignmentResult = (item: TeacherAssignment) => {
    const attempt = attempts.find((a) => a.roundId === item.roundId && a.examId === item.examId);
    if (attempt) {
      (navigation.navigate as any)('Result', {
        result: {
          attemptId: attempt.id,
          roundId: attempt.roundId,
          roundTitle: attempt.roundTitle,
          score: attempt.score,
          correctCount: attempt.correctCount,
          totalQuestions: attempt.totalQuestions,
          submittedAt: attempt.submittedAt,
          scoreHidden: attempt.scoreHidden,
          reviewHidden: attempt.reviewHidden,
          scoreAvailableAt: attempt.scoreAvailableAt,
          reviewAvailableAt: attempt.reviewAvailableAt,
          review: attempt.review?.map((r) => ({
            questionId: r.questionId,
            correct: r.correct,
            choiceId: r.choiceId,
          })),
        },
        durationSeconds: attempt.durationSeconds,
        fromHistory: true,
      });
    } else {
      const round = mockRounds.find((r) => r.id === item.roundId);
      const score = item.score ?? 90;
      (navigation.navigate as any)('Result', {
        result: {
          attemptId: 901,
          roundId: item.roundId,
          roundTitle: round?.title || item.title,
          score,
          correctCount: Math.round(score / 10),
          totalQuestions: item.questionCount,
          submittedAt: new Date().toISOString(),
        },
        durationSeconds: 420,
        fromHistory: true,
      });
    }
  };

  // Ôn theo vòng
  // Ôn nhanh: 10 câu ngẫu nhiên từ các bài đã học, chấm ngay từng câu
  const handlePracticeRound = () => {
    navigation.navigate('Practice', { topic: 'mixed' });
  };

  // Luyện theo chủ đề (mở Modal chọn chủ đề tương thích cả Web & Mobile)
  const handlePracticeTopic = () => {
    setTopicModalVisible(true);
  };

  const handleSelectTopicCategory = (cat: PracticeCategory) => {
    // Từ vựng → chọn chủ đề; Ngữ pháp → chọn thì / điểm ngữ pháp
    if (cat.id === 'vocab' || cat.id === 'grammar') {
      setTopicKind(cat.id);
      return;
    }
    closeTopicModal();
    navigation.navigate('Practice', { topic: cat.id as PracticeTopic });
  };

  const closeTopicModal = () => {
    setTopicModalVisible(false);
    setTopicKind(null);
  };

  const handleSelectSub = (kind: 'vocab' | 'grammar', sub: PracticeSub) => {
    closeTopicModal();
    navigation.navigate('Practice', { topic: kind, sub: sub.key, title: sub.title });
  };

  return (
    <ImageBackground
      source={require('../../../assets/background/Home.png')}
      style={styles.container}
      resizeMode="cover"
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          (isLandscape || isTablet) && styles.scrollContentWide,
          {
            paddingTop: insets.top > 0 ? insets.top + 8 : 16,
            paddingBottom: insets.bottom > 0 ? insets.bottom + 24 : 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1 & 2: Header + Chào học sinh + Xu + Streak */}
        <Animated.View entering={listEntering(0)}>
          <StudentHeader
            student={{
              ...studentInfo,
              name: user?.fullName || studentInfo.name,
            }}
            onPressProfile={() => navigation.navigate('Profile')}
          />
        </Animated.View>

        {/* 3: Nút lớn Bắt đầu ôn tập */}
        <Animated.View entering={listEntering(1)}>
          <GameButton
            label="Bắt đầu ôn tập"
            pulse
            onPress={() => navigation.navigate('RoundList')}
            style={styles.bigButton}
          />
        </Animated.View>

        {/* 3b: Sổ tay lỗi sai + Bảng xếp hạng */}
        <Animated.View entering={listEntering(1)} style={styles.quickRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sổ tay lỗi sai: ôn lại các câu đã làm sai"
            onPress={() => navigation.navigate('Mistakes')}
            style={({ pressed }) => [
              styles.quickCard,
              styles.quickPurple,
              pressed && styles.quickPressed,
            ]}
          >
            <Emoji name="memo" size={34} />
            <Text style={styles.quickText}>Sổ tay lỗi sai</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bảng xếp hạng XP"
            onPress={() => navigation.navigate('Leaderboard')}
            style={({ pressed }) => [
              styles.quickCard,
              styles.quickAmber,
              pressed && styles.quickPressed,
            ]}
          >
            <Emoji name="trophy" size={34} />
            <Text style={styles.quickText}>Bảng xếp hạng</Text>
          </Pressable>
        </Animated.View>

        {/* 4: Đợt thi hiện tại (Active) */}
        <Animated.View entering={listEntering(2)}>
          <CurrentSeason
            season={activeSeason}
            rounds={activeRounds}
            attempts={attempts}
            onSelectRound={handleSelectRound}
            onViewAllRounds={() => navigation.navigate('RoundList')}
          />
        </Animated.View>

        {/* 5: Đề kiểm tra giáo viên giao */}
        <Animated.View entering={listEntering(3)}>
          <AssignmentCard
            assignments={syncedAssignments}
            onStartAssignment={handleStartAssignment}
            onViewResult={handleViewAssignmentResult}
          />
        </Animated.View>

        {/* 6: Ôn tập nhanh */}
        <Animated.View entering={listEntering(4)}>
          <PracticeCard
            onPracticeRound={handlePracticeRound}
            onPracticeTopic={handlePracticeTopic}
          />
        </Animated.View>

        {/* 7: Tiến độ học tập */}
        <Animated.View entering={listEntering(5)}>
          <LearningProgress
            completed={completedLessonsCount}
            total={totalLessonsCount}
            quote={learningProgress.quote}
          />
        </Animated.View>
      </ScrollView>

      {/* Modal chọn chủ đề luyện tập */}
      <Modal
        visible={topicModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeTopicModal}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeTopicModal}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <WoodLabel
              text={
                topicKind === 'vocab'
                  ? 'Từ vựng theo chủ đề'
                  : topicKind === 'grammar'
                    ? 'Ngữ pháp · các thì'
                    : 'Luyện theo chủ đề'
              }
              fontSize={16}
            />
            <Text style={styles.modalSub}>
              {topicKind === 'vocab'
                ? 'Chọn chủ đề từ vựng muốn luyện:'
                : topicKind === 'grammar'
                  ? 'Chọn thì / điểm ngữ pháp muốn luyện:'
                  : 'Chọn phần bạn muốn ôn luyện (có giải thích chi tiết từng câu):'}
            </Text>

            {topicKind ? (
              <ScrollView style={styles.subList} contentContainerStyle={styles.subListContent}>
                {catalogQuery.isLoading ? (
                  <Text style={styles.topicDesc}>Đang tải…</Text>
                ) : catalogQuery.error ? (
                  <Text style={styles.topicDesc}>
                    {queryErrorMessage(catalogQuery.error) ?? 'Không tải được danh sách.'}
                  </Text>
                ) : (
                  (catalogQuery.data?.[topicKind] ?? []).map((sub) => (
                    <Pressable
                      key={sub.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Luyện ${sub.title}`}
                      onPress={() => handleSelectSub(topicKind, sub)}
                      style={({ pressed }) => [styles.topicItem, pressed && { opacity: 0.85 }]}
                    >
                      <YStack flex={1} gap={2}>
                        <Text style={styles.topicTitle}>{sub.title}</Text>
                        <Text style={styles.topicDesc}>
                          {sub.description}
                          {sub.available > 0 ? ` · ${sub.available} câu` : ' · Cú AI soạn câu mới'}
                        </Text>
                      </YStack>
                      <Ionicons
                        name="play-circle"
                        size={24}
                        color={topicKind === 'vocab' ? '#16a34a' : '#2563eb'}
                      />
                    </Pressable>
                  ))
                )}
              </ScrollView>
            ) : null}

            <YStack width="100%" gap={8} display={topicKind ? 'none' : 'flex'}>
              {practiceCategories.map((cat) => (
                <Pressable
                  key={cat.id}
                  accessibilityRole="button"
                  onPress={() => handleSelectTopicCategory(cat)}
                  style={({ pressed }) => [styles.topicItem, pressed && { opacity: 0.85 }]}
                >
                  <View style={[styles.topicIconWrap, { backgroundColor: cat.color + '18' }]}>
                    <Emoji name={cat.icon as EmojiName} size={26} />
                  </View>
                  <YStack flex={1} gap={2}>
                    <Text style={styles.topicTitle}>{cat.title}</Text>
                    <Text style={styles.topicDesc}>{cat.description}</Text>
                  </YStack>
                  <Ionicons name="play-circle" size={24} color={cat.color} />
                </Pressable>
              ))}
            </YStack>

            <Pressable
              accessibilityRole="button"
              onPress={() => (topicKind ? setTopicKind(null) : closeTopicModal())}
              style={styles.modalCloseBtn}
            >
              <Text style={styles.modalCloseText}>{topicKind ? '← Chọn phần khác' : 'Đóng'}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#5CB4F8',
    width: '100%',
    height: '100%',
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    gap: 16,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  scrollContentWide: {
    maxWidth: 880,
  },
  bigButton: {
    width: '100%',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 12,
  },
  quickCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 18,
    borderWidth: 2.5,
    backgroundColor: '#ffffff',
  },
  quickPurple: { borderColor: '#ddd6fe', boxShadow: '0px 4px 0px 0px #a78bfa' },
  quickAmber: { borderColor: '#fde68a', boxShadow: '0px 4px 0px 0px #f59e0b' },
  quickPressed: { transform: [{ translateY: 2 }], opacity: 0.92 },
  quickText: {
    flex: 1,
    fontFamily: gameFonts.bodyBold,
    fontSize: 14,
    color: '#1e293b',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  subList: {
    width: '100%',
    maxHeight: 420,
  },
  subListContent: {
    gap: 8,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#fffdf8',
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#fed7aa',
    padding: 18,
    alignItems: 'center',
    gap: 12,
  },
  modalSub: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
  },
  topicList: {
    width: '100%',
    gap: 8,
  },
  topicItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#e2e8f0',
    padding: 10,
  },
  topicIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicInfo: {
    flex: 1,
    gap: 2,
  },
  topicTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 14,
    color: '#1e293b',
  },
  topicDesc: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
  },
  modalCloseBtn: {
    width: '100%',
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    marginTop: 2,
  },
  modalCloseText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
    color: '#334155',
  },
});
