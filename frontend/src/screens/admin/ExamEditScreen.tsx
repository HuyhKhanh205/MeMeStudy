import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import DraftQuestionCard from '../../components/exam/DraftQuestionCard';
import { ErrorBlock, LoadingBlock, Page, teacherStyles } from '../../components/teacher/ui';
import type { TeacherStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useGetExamDetailQuery,
  useUpdateExamQuestionsMutation,
} from '../../store/api';
import { spacing } from '../../theme';
import type { DraftQuestion, ExamDetail } from '../../types';
import { confirm, showAlert } from '../../utils/confirm';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ExamEdit'>;

const emptyQuestion = (): DraftQuestion => ({
  content: '',
  choices: ['', '', '', ''],
  correctIndex: 0,
  explanation: '',
});

/** Câu hỏi đã lưu → dạng bản nháp để sửa. */
function toDrafts(detail: ExamDetail): DraftQuestion[] {
  return detail.questions.map((q) => ({
    content: q.content,
    choices: q.choices.map((c) => c.content),
    correctIndex: Math.max(
      0,
      q.choices.findIndex((c) => c.id === q.correctChoiceId),
    ),
    explanation: q.explanation ?? '',
    imageUrl: q.imageUrl ?? null,
    audioUrl: q.audioUrl ?? null,
    answerType: q.answerType === 'SHORT' ? 'SHORT' : 'CHOICE',
    answerText: q.answerText ?? null,
  }));
}

function firstProblem(questions: DraftQuestion[]): string | null {
  if (questions.length === 0) return 'Đề cần ít nhất 1 câu hỏi.';
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q.content.trim()) return `Câu ${i + 1}: chưa có nội dung.`;
    if (q.answerType === 'SHORT') {
      if (!(q.answerText ?? '').trim()) return `Câu ${i + 1}: chưa có đáp án mẫu cho câu tự luận.`;
    } else {
      if (q.choices.length < 2) return `Câu ${i + 1}: cần ít nhất 2 lựa chọn.`;
      if (q.choices.some((c) => !c.trim())) return `Câu ${i + 1}: còn lựa chọn để trống.`;
    }
    if (q.audioUrl?.startsWith('tts:') && !q.audioUrl.slice(4).trim()) {
      return `Câu ${i + 1}: lời đọc bằng giọng máy đang trống.`;
    }
  }
  return null;
}

/** Sửa câu hỏi của đề giáo viên đã tạo (thêm / bớt / sửa câu, ảnh, audio, lời đọc). */
export default function ExamEditScreen({ route, navigation }: Props) {
  const { data, error, isLoading, refetch } = useGetExamDetailQuery(route.params.examId);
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
  if (data.exam.source !== 'TEACHER') {
    return (
      <Page>
        <ErrorBlock message="Bài của vòng thi không sửa câu hỏi được. Hãy nhân bản đề rồi sửa bản sao." />
      </Page>
    );
  }
  // Tách thân màn: bản nháp khởi tạo đúng một lần từ dữ liệu đã tải
  return <Editor detail={data} onDone={() => navigation.goBack()} />;
}

function Editor({ detail, onDone }: { detail: ExamDetail; onDone: () => void }) {
  const [questions, setQuestions] = useState<DraftQuestion[]>(() => toDrafts(detail));
  const [save, saveState] = useUpdateExamQuestionsMutation();
  const [formError, setFormError] = useState<string | null>(null);

  const update = (index: number, patch: Partial<DraftQuestion>) =>
    setQuestions((qs) => qs.map((q, i) => (i === index ? { ...q, ...patch } : q)));

  const remove = async (index: number) => {
    const ok = await confirm('Xoá câu hỏi?', `Bỏ câu ${index + 1} khỏi đề.`, {
      confirmText: 'Xoá',
      destructive: true,
    });
    if (ok) setQuestions((qs) => qs.filter((_, i) => i !== index));
  };

  const submit = async () => {
    setFormError(null);
    const problem = firstProblem(questions);
    if (problem) return setFormError(problem);
    if (detail.stats.submissionCount > 0) {
      const ok = await confirm(
        'Đề đã có bài nộp',
        `${detail.stats.submissionCount} bài đã nộp sẽ giữ nguyên điểm (không chấm lại), nhưng không xem lại được chi tiết từng câu cũ nữa. Vẫn lưu?`,
        { confirmText: 'Vẫn lưu' },
      );
      if (!ok) return;
    }
    const result = await save({
      examId: detail.exam.id,
      questions: questions.map((q) => {
        const isShort = q.answerType === 'SHORT';
        return {
          content: q.content.trim(),
          choices: isShort ? [] : q.choices.map((c) => c.trim()),
          correctIndex: isShort ? 0 : q.correctIndex,
          explanation: q.explanation.trim(),
          imageUrl: q.imageUrl ?? null,
          audioUrl: q.audioUrl ?? null,
          answerType: isShort ? ('SHORT' as const) : ('CHOICE' as const),
          answerText: isShort ? (q.answerText ?? '').trim() : null,
        };
      }),
    });
    if ('error' in result && result.error) {
      setFormError(queryErrorMessage(result.error) ?? 'Không lưu được câu hỏi.');
      return;
    }
    await showAlert('Đã lưu câu hỏi', `Đề hiện có ${questions.length} câu.`);
    onDone();
  };

  return (
    <Page>
      <View style={styles.head}>
        <Text style={teacherStyles.title}>{detail.exam.title}</Text>
        <Text style={teacherStyles.muted}>
          Sửa nội dung, lựa chọn, đáp án, lời giải; thêm ảnh, audio hoặc lời đọc bằng giọng máy.
          {detail.stats.submissionCount > 0
            ? ` Đề đã có ${detail.stats.submissionCount} bài nộp — điểm cũ giữ nguyên.`
            : ''}
        </Text>
      </View>
      {questions.map((q, i) => (
        <DraftQuestionCard
          key={i}
          question={q}
          index={i}
          onChange={(patch) => update(i, patch)}
          onRemove={() => void remove(i)}
          disabled={saveState.isLoading}
        />
      ))}
      <Button
        title="+ Thêm câu hỏi"
        variant="secondary"
        onPress={() => setQuestions((qs) => [...qs, emptyQuestion()])}
        disabled={saveState.isLoading || questions.length >= 50}
      />
      {formError ? <ErrorBlock message={formError} /> : null}
      <Button
        title={`Lưu câu hỏi (${questions.length} câu)`}
        onPress={() => void submit()}
        loading={saveState.isLoading}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
});
