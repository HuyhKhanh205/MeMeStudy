import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import QuestionPreview from '../../components/teacher/QuestionPreview';
import {
  Badge,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  ScoreBadge,
  Segmented,
  StatGrid,
  StatTile,
  formatDateTime,
  formatDuration,
  scoreTone,
  teacherStyles,
} from '../../components/teacher/ui';
import type { TeacherStackParamList } from '../../navigation/types';
import { queryErrorMessage, useDeleteExamMutation, useGetExamDetailQuery } from '../../store/api';
import { colors, spacing } from '../../theme';
import { confirm, showAlert } from '../../utils/confirm';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ExamDetail'>;
type Tab = 'results' | 'questions';

/** Chi tiết đề: thông tin, số liệu, bảng điểm từng học sinh và xem trước câu hỏi. Đề giáo viên giao thì xoá được. */
export default function ExamDetailScreen({ route, navigation }: Props) {
  const { examId } = route.params;
  const { data, error, isLoading, isFetching, refetch } = useGetExamDetailQuery(examId, {
    refetchOnMountOrArgChange: true,
  });
  const [deleteExam, deleteState] = useDeleteExamMutation();
  const [tab, setTab] = useState<Tab>('results');

  if (isLoading) {
    return (
      <Page>
        <LoadingBlock />
      </Page>
    );
  }
  if (!data) {
    return (
      <Page>
        <ErrorBlock message={queryErrorMessage(error) ?? 'Không tải được đề.'} onRetry={refetch} />
      </Page>
    );
  }

  const { exam, stats, results, questions } = data;
  const isTeacherExam = exam.source === 'TEACHER';

  const removeExam = async () => {
    const ok = await confirm(
      'Xoá đề này?',
      `“${exam.title}” sẽ bị xoá cùng câu hỏi, ảnh / audio và ${stats.submissionCount} bài làm của học sinh. Không hoàn tác được.`,
      { confirmText: 'Xoá đề', destructive: true },
    );
    if (!ok) return;
    const result = await deleteExam(exam.id);
    if ('error' in result && result.error) {
      void showAlert('Không xoá được', queryErrorMessage(result.error) ?? 'Có lỗi xảy ra.');
      return;
    }
    navigation.goBack();
  };

  const info = [exam.roundTitle, `${questions.length} câu`, `${exam.durationMinutes} phút`];
  if (exam.deadline) info.push(`hạn ${exam.deadline}`);

  return (
    <Page onRefresh={refetch} refreshing={isFetching}>
      <View style={styles.header}>
        <Badge
          label={isTeacherExam ? 'Đề giáo viên giao' : `Bài ${exam.order} của vòng`}
          tone={isTeacherExam ? 'primary' : 'neutral'}
        />
        <Text style={teacherStyles.title}>{exam.title}</Text>
        <Text style={teacherStyles.muted}>{info.join(' · ')}</Text>
      </View>

      <StatGrid>
        <StatTile label="Bài nộp" value={stats.submissionCount} />
        <StatTile
          label="Điểm trung bình"
          value={stats.averageScore ?? '–'}
          tone={scoreTone(stats.averageScore)}
        />
        <StatTile label="Cao nhất" value={stats.highestScore ?? '–'} />
        <StatTile label="Thấp nhất" value={stats.lowestScore ?? '–'} />
      </StatGrid>

      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'results', label: `Kết quả (${results.length})` },
          { value: 'questions', label: `Câu hỏi (${questions.length})` },
        ]}
      />

      {tab === 'results' ? (
        results.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="Chưa có học sinh nộp bài"
            message={
              isTeacherExam
                ? 'Đề đã hiện ở mục “Đề kiểm tra giáo viên giao” trên trang chủ học sinh.'
                : undefined
            }
          />
        ) : (
          <RowGroup>
            {results.map((r, i) => (
              <Row
                key={r.attemptId}
                leading={<Text style={styles.rank}>{i + 1}</Text>}
                title={r.studentName}
                subtitle={[
                  r.className,
                  `đúng ${r.correctCount}/${r.totalQuestions}`,
                  formatDuration(r.durationSeconds),
                  formatDateTime(r.submittedAt),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<ScoreBadge score={r.score} />}
                accessibilityLabel={`Hạng ${i + 1}: ${r.studentName}, ${r.score} điểm, đúng ${r.correctCount} trên ${r.totalQuestions} câu`}
              />
            ))}
          </RowGroup>
        )
      ) : questions.length === 0 ? (
        <EmptyState icon="list-outline" title="Đề chưa có câu hỏi" />
      ) : (
        questions.map((q, i) => <QuestionPreview key={q.id} question={q} index={i} />)
      )}

      {isTeacherExam ? (
        <View style={styles.danger}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xoá đề ${exam.title}`}
            onPress={() => void removeExam()}
            disabled={deleteState.isLoading}
            style={({ pressed }) => [
              styles.deleteBtn,
              (pressed || deleteState.isLoading) && styles.dim,
            ]}
          >
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
            <Text style={styles.deleteText}>
              {deleteState.isLoading ? 'Đang xoá…' : 'Xoá đề này'}
            </Text>
          </Pressable>
          <Text style={teacherStyles.muted}>
            Xoá cả câu hỏi, ảnh / audio và bài làm của học sinh.
          </Text>
        </View>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xs,
  },
  rank: {
    width: 22,
    fontSize: 14,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  deleteText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.danger,
  },
  dim: {
    opacity: 0.5,
  },
  danger: {
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
