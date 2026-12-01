import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import QuestionPreview from '../../components/teacher/QuestionPreview';
import { StatusBadge } from '../../components/teacher/form';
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
import {
  queryErrorMessage,
  useDeleteExamMutation,
  useDuplicateExamMutation,
  useGetExamDetailQuery,
  useResetAttemptMutation,
  useSaveAttemptCommentMutation,
  useUpdateExamSettingsMutation,
} from '../../store/api';
import type { ExamDetail, SubmissionRow } from '../../types';
import { colors, spacing } from '../../theme';
import { confirm, showAlert } from '../../utils/confirm';
import { buildCsv, safeFileName, shareCsv } from '../../utils/exportCsv';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ExamDetail'>;
type Tab = 'results' | 'questions';

/** Tóm tắt cài đặt đáng chú ý dưới dạng nhãn nhỏ. */
function settingBadges({ settings: s, exam }: ExamDetail): string[] {
  const out: string[] = [];
  const t = (iso: string | null) => (iso ? formatDateTime(iso) : '');
  if (exam.source === 'TEACHER') {
    if (s.openAt) out.push(`Mở ${t(s.openAt)}`);
    if (s.closeAt) out.push(`Đóng ${t(s.closeAt)}`);
    if (s.maxAttempts > 1) out.push(`Tối đa ${s.maxAttempts} lần`);
  }
  if (s.scorePolicy === 'AFTER_CLOSE') out.push('Điểm: sau khi đóng');
  if (s.scorePolicy === 'HIDDEN') out.push('Ẩn điểm');
  if (s.reviewPolicy === 'NEVER') out.push('Không xem lại');
  if (s.reviewPolicy === 'AFTER_CLOSE') out.push('Xem lại: sau khi đóng');
  if (s.reviewPolicy === 'AFTER_TIME') out.push(`Xem lại từ ${t(s.reviewAt)}`);
  if (s.shuffleQuestions || s.shuffleChoices) out.push('Xáo trộn');
  if (!s.allowPractice) out.push('Không ôn tập');
  if (s.preventScreenshot) out.push('Chặn chụp màn hình');
  if (s.maxLeaves > 0) out.push(`Tự nộp khi rời > ${s.maxLeaves} lần`);
  return out;
}

function ActionButton({
  icon,
  label,
  onPress,
  primary,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.action,
        primary && styles.actionPrimary,
        (pressed || disabled) && styles.dim,
      ]}
    >
      <Ionicons name={icon} size={18} color={primary ? colors.white : colors.text} />
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

/** Chi tiết đề: thông tin, cài đặt, số liệu, bảng điểm từng học sinh và xem trước câu hỏi. */
export default function ExamDetailScreen({ route, navigation }: Props) {
  const { examId } = route.params;
  const { data, error, isLoading, isFetching, refetch } = useGetExamDetailQuery(examId, {
    refetchOnMountOrArgChange: true,
  });
  const [deleteExam, deleteState] = useDeleteExamMutation();
  const [updateSettings, updateState] = useUpdateExamSettingsMutation();
  const [duplicateExam, duplicateState] = useDuplicateExamMutation();
  const [resetAttempt] = useResetAttemptMutation();
  const [tab, setTab] = useState<Tab>('results');
  const [saveComment, commentState] = useSaveAttemptCommentMutation();
  // Đang viết nhận xét cho bài làm nào (null = không mở ô nhận xét)
  const [commentFor, setCommentFor] = useState<SubmissionRow | null>(null);
  const [commentText, setCommentText] = useState('');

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
  // Giáo viên chỉ sửa đề mình tạo; bài của vòng chỉ quản trị viên sửa (máy chủ cũng chặn)
  const canManage = exam.canManage !== false;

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
  const settings = data.settings;

  /** Bật / tắt "Hiện với học sinh" ngay tại đây (giữ nguyên các cài đặt khác). */
  const toggleVisible = async () => {
    const result = await updateSettings({
      examId: exam.id,
      body: {
        ...settings,
        visible: !settings.visible,
        title: exam.title,
        durationMinutes: exam.durationMinutes,
      },
    });
    if ('error' in result && result.error) {
      void showAlert('Không đổi được', queryErrorMessage(result.error) ?? 'Có lỗi xảy ra.');
    }
  };

  const duplicate = async () => {
    const ok = await confirm(
      'Nhân bản đề?',
      'Tạo đề mới giống hệt (câu hỏi, ảnh, audio, cài đặt) ở trạng thái ẩn để bạn chỉnh rồi mới giao.',
      { confirmText: 'Nhân bản' },
    );
    if (!ok) return;
    const result = await duplicateExam(exam.id);
    if ('data' in result && result.data) {
      navigation.replace('ExamDetail', { examId: result.data.examId });
    } else {
      void showAlert('Không nhân bản được', queryErrorMessage(result.error) ?? 'Có lỗi xảy ra.');
    }
  };

  const openComment = (r: SubmissionRow) => {
    setCommentFor(r);
    setCommentText(r.teacherComment ?? '');
  };

  const submitComment = async () => {
    if (!commentFor) return;
    const result = await saveComment({
      examId: exam.id,
      attemptId: commentFor.attemptId,
      comment: commentText,
    });
    if ('error' in result && result.error) {
      void showAlert('Không lưu được', queryErrorMessage(result.error) ?? 'Có lỗi xảy ra.');
      return;
    }
    setCommentFor(null);
  };

  /** Xuất bảng điểm ra file CSV (mở được bằng Excel). */
  const exportResults = async () => {
    const header = [
      'STT',
      'Họ và tên',
      'Lớp',
      'Điểm',
      'Số câu đúng',
      'Tổng số câu',
      'Thời gian làm (giây)',
      'Nộp lúc',
      'Nộp trễ (phút)',
      'Số lần rời app',
      'Nhận xét',
    ];
    const rows = results.map((r, i) => [
      i + 1,
      r.studentName,
      r.className ?? '',
      r.score,
      r.correctCount,
      r.totalQuestions,
      r.durationSeconds ?? '',
      formatDateTime(r.submittedAt),
      r.lateSeconds ? Math.ceil(r.lateSeconds / 60) : 0,
      r.leaveCount ?? 0,
      r.teacherComment ?? '',
    ]);
    const summary = [
      [],
      ['Đề', exam.title],
      ['Vòng', exam.roundTitle],
      ['Số bài nộp', stats.submissionCount],
      ['Điểm trung bình', stats.averageScore ?? ''],
      ['Cao nhất', stats.highestScore ?? ''],
      ['Thấp nhất', stats.lowestScore ?? ''],
    ];
    try {
      await shareCsv(
        `bang-diem-${safeFileName(exam.title)}`,
        buildCsv([header, ...rows, ...summary]),
      );
    } catch (e) {
      void showAlert('Không xuất được file', e instanceof Error ? e.message : 'Có lỗi xảy ra.');
    }
  };

  const statsById = new Map((data.questionStats ?? []).map((st) => [st.questionId, st]));

  const allowRetake = async (r: SubmissionRow) => {
    const ok = await confirm(
      'Cho làm lại?',
      `Xoá bài làm ${r.score} điểm của ${r.studentName} (nộp ${formatDateTime(r.submittedAt)}). Học sinh sẽ làm lại được nếu đề còn mở. Không hoàn tác được.`,
      { confirmText: 'Xoá bài, cho làm lại', destructive: true },
    );
    if (!ok) return;
    const result = await resetAttempt({ examId: exam.id, attemptId: r.attemptId });
    if ('error' in result && result.error) {
      void showAlert('Không xoá được', queryErrorMessage(result.error) ?? 'Có lỗi xảy ra.');
    }
  };

  return (
    <Page onRefresh={refetch} refreshing={isFetching}>
      <View style={styles.header}>
        <Badge
          label={isTeacherExam ? 'Đề giáo viên giao' : `Bài ${exam.order} của vòng`}
          tone={isTeacherExam ? 'primary' : 'neutral'}
        />
        <Text style={teacherStyles.title}>{exam.title}</Text>
        <Text style={teacherStyles.muted}>{info.join(' · ')}</Text>
        {!canManage ? (
          <Text style={teacherStyles.muted}>
            {exam.ownerName
              ? `Đề của ${exam.ownerName} — bạn chỉ xem và nhân bản được.`
              : 'Bài của vòng thi — chỉ quản trị viên sửa được. Bạn có thể nhân bản để dùng.'}
          </Text>
        ) : null}
        <View style={styles.badges}>
          <StatusBadge status={exam.status} />
          {settingBadges(data).map((b) => (
            <Badge key={b} label={b} />
          ))}
        </View>
      </View>

      <View style={styles.actions}>
        {canManage ? (
          <ActionButton
            icon="settings-outline"
            label="Cài đặt đề"
            primary
            onPress={() => navigation.navigate('ExamSettings', { examId: exam.id })}
          />
        ) : null}
        {isTeacherExam && canManage ? (
          <ActionButton
            icon={settings.visible ? 'eye-off-outline' : 'eye-outline'}
            label={
              updateState.isLoading
                ? 'Đang lưu…'
                : settings.visible
                  ? 'Ẩn với học sinh'
                  : 'Hiện với học sinh'
            }
            onPress={() => void toggleVisible()}
            disabled={updateState.isLoading}
          />
        ) : null}
        {canManage && (isTeacherExam || exam.order > 0) ? (
          <ActionButton
            icon="create-outline"
            label="Sửa câu hỏi"
            onPress={() => navigation.navigate('ExamEdit', { examId: exam.id })}
          />
        ) : null}
        <ActionButton
          icon="copy-outline"
          label={duplicateState.isLoading ? 'Đang nhân bản…' : 'Nhân bản'}
          onPress={() => void duplicate()}
          disabled={duplicateState.isLoading}
        />
        <ActionButton
          icon="download-outline"
          label="Xuất Excel"
          onPress={() => void exportResults()}
          disabled={results.length === 0}
        />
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
                  r.lateSeconds ? `nộp trễ ${Math.ceil(r.lateSeconds / 60)} phút` : '',
                  r.leaveCount ? `rời app ${r.leaveCount} lần` : '',
                  r.teacherComment ? 'đã nhận xét' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                // Không đặt nút con trong dòng (web cấm <button> lồng nhau): cho làm lại nằm trong ô thao tác
                trailing={<ScoreBadge score={r.score} />}
                onPress={canManage ? () => openComment(r) : undefined}
                accessibilityLabel={`Hạng ${i + 1}: ${r.studentName}, ${r.score} điểm, đúng ${r.correctCount} trên ${r.totalQuestions} câu${canManage ? '. Chạm để nhận xét hoặc cho làm lại' : ''}`}
              />
            ))}
          </RowGroup>
        )
      ) : null}

      {tab === 'results' && commentFor ? (
        <View style={styles.commentBox}>
          <Text style={styles.commentTitle}>Nhận xét cho {commentFor.studentName}</Text>
          <Text style={teacherStyles.muted}>
            Học sinh thấy nhận xét ở màn Kết quả của bài này. “Cho làm lại” xoá bài làm này.
          </Text>
          <TextInput
            style={styles.commentInput}
            value={commentText}
            onChangeText={setCommentText}
            placeholder="Vd: Em làm tốt phần từ vựng, cần ôn lại thì hiện tại đơn."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={1000}
            accessibilityLabel={`Nhận xét cho ${commentFor.studentName}`}
          />
          <View style={styles.actions}>
            <ActionButton
              icon="checkmark"
              label={commentState.isLoading ? 'Đang lưu…' : 'Lưu nhận xét'}
              primary
              onPress={() => void submitComment()}
              disabled={commentState.isLoading}
            />
            <ActionButton
              icon="refresh"
              label="Cho làm lại"
              onPress={() => {
                const r = commentFor;
                setCommentFor(null);
                void allowRetake(r);
              }}
            />
            <ActionButton icon="close" label="Đóng" onPress={() => setCommentFor(null)} />
          </View>
        </View>
      ) : null}

      {tab === 'results' ? null : questions.length === 0 ? (
        <EmptyState icon="list-outline" title="Đề chưa có câu hỏi" />
      ) : (
        questions.map((q, i) => (
          <QuestionPreview key={q.id} question={q} index={i} stats={statsById.get(q.id)} />
        ))
      )}

      {isTeacherExam && canManage ? (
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
  commentBox: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  commentTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  commentInput: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.sm,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  actionPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  actionTextPrimary: {
    color: colors.white,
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
