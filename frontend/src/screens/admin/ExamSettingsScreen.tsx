import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import {
  ChoiceList,
  DateTimeField,
  FormCard,
  Stepper,
  SwitchRow,
} from '../../components/teacher/form';
import {
  ErrorBlock,
  LoadingBlock,
  Page,
  SectionHeader,
  teacherStyles,
} from '../../components/teacher/ui';
import ExamClassesCard from '../../components/teacher/ExamClassesCard';
import type { TeacherStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useGetExamDetailQuery,
  useUpdateExamSettingsMutation,
} from '../../store/api';
import { colors, radius, spacing } from '../../theme';
import type { ExamSettingsUpdate, ReviewPolicy, ScorePolicy } from '../../types';
import { showAlert } from '../../utils/confirm';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ExamSettings'>;

const fmt = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Tóm tắt bằng lời thường: học sinh sẽ trải nghiệm đề này thế nào. */
function summarize(f: ExamSettingsUpdate, teacherExam: boolean): string[] {
  const lines: string[] = [];
  if (teacherExam && !f.visible) {
    lines.push('Đề đang ẩn: học sinh chưa thấy đề này.');
  } else {
    if (teacherExam) {
      lines.push(f.openAt ? `Mở cho làm từ ${fmt(f.openAt)}.` : 'Mở cho làm ngay.');
      lines.push(
        f.closeAt
          ? `Hạn nộp: ${fmt(f.closeAt)} (sau đó không làm chính thức được nữa).`
          : 'Không có hạn nộp.',
      );
    }
    lines.push(
      `Làm trong ${f.durationMinutes} phút, tối đa ${f.maxAttempts} lần${f.shuffleQuestions || f.shuffleChoices ? ', ' + [f.shuffleQuestions && 'xáo câu hỏi', f.shuffleChoices && 'xáo đáp án'].filter(Boolean).join(' và ') : ''}.`,
    );
  }
  lines.push(
    f.scorePolicy === 'IMMEDIATE'
      ? 'Thấy điểm ngay khi nộp.'
      : f.scorePolicy === 'AFTER_CLOSE'
        ? `Thấy điểm sau khi đóng đề${f.closeAt ? ` (${fmt(f.closeAt)})` : ''}.`
        : 'Không thấy điểm (chỉ giáo viên xem).',
  );
  lines.push(
    f.reviewPolicy === 'NEVER'
      ? 'Không được xem lại đáp án, lời giải.'
      : f.reviewPolicy === 'IMMEDIATE'
        ? 'Xem lại đáp án, lời giải ngay sau khi nộp.'
        : f.reviewPolicy === 'AFTER_CLOSE'
          ? 'Xem lại đáp án, lời giải sau khi đóng đề.'
          : `Xem lại đáp án, lời giải từ ${fmt(f.reviewAt)}.`,
  );
  lines.push(
    f.allowPractice ? 'Được ôn tập lại sau khi được xem lại bài.' : 'Không được ôn tập lại.',
  );
  if (teacherExam && f.preventScreenshot) {
    lines.push('Không chụp / quay được màn hình khi làm bài (điện thoại).');
  }
  if (teacherExam && f.maxLeaves > 0) {
    lines.push(`Bị tự nộp bài nếu rời ứng dụng quá ${f.maxLeaves} lần.`);
  }
  return lines;
}

/** Cài đặt đề: thời gian, ẩn/hiện, lịch mở/đóng, xem điểm, xem lại, số lần làm, xáo trộn, ôn tập. */
export default function ExamSettingsScreen({ route, navigation }: Props) {
  const { examId } = route.params;
  const { data, error, isLoading, refetch } = useGetExamDetailQuery(examId);
  const [save, saveState] = useUpdateExamSettingsMutation();
  // Chỉ lưu bản đã sửa; chưa sửa gì thì dùng thẳng cài đặt từ máy chủ
  const [edited, setForm] = useState<ExamSettingsUpdate | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const form: ExamSettingsUpdate | null = useMemo(
    () =>
      edited ??
      (data
        ? { title: data.exam.title, durationMinutes: data.exam.durationMinutes, ...data.settings }
        : null),
    [data, edited],
  );

  const teacherExam = data?.exam.source === 'TEACHER';
  const summary = useMemo(() => (form ? summarize(form, teacherExam) : []), [form, teacherExam]);

  if (isLoading) {
    return (
      <Page>
        <LoadingBlock />
      </Page>
    );
  }
  if (!data || !form) {
    return (
      <Page>
        <ErrorBlock message={queryErrorMessage(error) ?? 'Không tải được đề.'} onRetry={refetch} />
      </Page>
    );
  }

  const set = <K extends keyof ExamSettingsUpdate>(key: K, value: ExamSettingsUpdate[K]) =>
    setForm({ ...form, [key]: value });

  const setScorePolicy = (v: ScorePolicy) =>
    setForm({
      ...form,
      scorePolicy: v,
      reviewPolicy: v === 'HIDDEN' ? 'NEVER' : form.reviewPolicy,
    });

  const submit = async () => {
    setFormError(null);
    const f = form;
    if (!f.title.trim()) return setFormError('Tên đề không được để trống.');
    if (f.openAt && f.closeAt && new Date(f.closeAt) <= new Date(f.openAt)) {
      return setFormError('Thời điểm đóng đề phải sau thời điểm mở đề.');
    }
    if ((f.scorePolicy === 'AFTER_CLOSE' || f.reviewPolicy === 'AFTER_CLOSE') && !f.closeAt) {
      return setFormError('Chọn “sau khi đóng đề” thì cần đặt thời điểm đóng đề.');
    }
    if (f.reviewPolicy === 'AFTER_TIME' && !f.reviewAt) {
      return setFormError('Hãy chọn thời điểm cho xem lại bài.');
    }
    const result = await save({ examId, body: { ...f, title: f.title.trim() } });
    if ('error' in result && result.error) {
      setFormError(queryErrorMessage(result.error) ?? 'Không lưu được cài đặt.');
      return;
    }
    await showAlert(
      'Đã lưu cài đặt',
      'Học sinh thấy thay đổi ở lần mở ứng dụng hoặc tải lại trang chủ tiếp theo.',
    );
    navigation.goBack();
  };

  const closeLocked = !form.closeAt;
  const reviewOptions: { value: ReviewPolicy; label: string; hint?: string; disabled?: boolean }[] =
    [
      { value: 'IMMEDIATE', label: 'Ngay sau khi nộp', disabled: form.scorePolicy === 'HIDDEN' },
      {
        value: 'AFTER_CLOSE',
        label: 'Sau khi đóng đề',
        hint: closeLocked ? 'Cần đặt thời điểm đóng đề' : undefined,
        disabled: closeLocked || form.scorePolicy === 'HIDDEN',
      },
      { value: 'AFTER_TIME', label: 'Từ một thời điểm', disabled: form.scorePolicy === 'HIDDEN' },
      { value: 'NEVER', label: 'Không cho xem lại' },
    ];

  return (
    <Page>
      <View style={styles.head}>
        <Text style={teacherStyles.title}>{data.exam.title}</Text>
        <Text style={teacherStyles.muted}>
          {teacherExam
            ? 'Đề giáo viên giao — chỉnh được mọi cài đặt.'
            : 'Bài của vòng thi — luôn hiện và mở theo tiến độ vòng, chỉ chỉnh được thời gian, kết quả và xáo trộn.'}
        </Text>
      </View>

      <SectionHeader title="Thông tin" />
      <FormCard>
        <TextField
          label="Tên đề"
          value={form.title}
          onChangeText={(t) => set('title', t)}
          maxLength={180}
        />
        <Stepper
          label="Thời gian làm bài"
          hint="Hết giờ ứng dụng tự nộp bài"
          value={form.durationMinutes}
          onChange={(v) => set('durationMinutes', v)}
          min={1}
          max={180}
          step={5}
          unit="phút"
        />
      </FormCard>

      {teacherExam ? (
        <>
          <SectionHeader title="Lớp học" />
          <ExamClassesCard examId={examId} />

          <SectionHeader title="Hiển thị & lịch" />
          <FormCard>
            <SwitchRow
              label="Hiện với học sinh"
              hint={
                form.visible
                  ? 'Học sinh thấy đề ở trang chủ'
                  : 'Đang ẩn — chuẩn bị xong rồi hãy bật'
              }
              value={form.visible}
              onChange={(v) => set('visible', v)}
            />
            <DateTimeField
              label="Mở đề lúc"
              hint="Trước giờ này học sinh thấy đề nhưng chưa làm được"
              value={form.openAt}
              onChange={(v) => set('openAt', v)}
              emptyLabel="mở ngay"
              quick={[
                { label: 'Bây giờ', minutes: 0 },
                { label: '+1 giờ', minutes: 60 },
                { label: 'Ngày mai', minutes: 24 * 60 },
              ]}
            />
            <DateTimeField
              label="Đóng đề lúc (hạn nộp)"
              hint="Sau giờ này không làm chính thức được nữa"
              value={form.closeAt}
              onChange={(v) =>
                setForm({
                  ...form,
                  closeAt: v,
                  // Bỏ giờ đóng thì các lựa chọn "sau khi đóng đề" không còn ý nghĩa → về "ngay sau khi nộp"
                  ...(v
                    ? {}
                    : {
                        scorePolicy:
                          form.scorePolicy === 'AFTER_CLOSE' ? 'IMMEDIATE' : form.scorePolicy,
                        reviewPolicy:
                          form.reviewPolicy === 'AFTER_CLOSE' ? 'IMMEDIATE' : form.reviewPolicy,
                      }),
                })
              }
              emptyLabel="không có hạn"
              quick={[
                { label: '+1 giờ', minutes: 60 },
                { label: '+1 ngày', minutes: 24 * 60 },
                { label: '+7 ngày', minutes: 7 * 24 * 60 },
              ]}
            />
          </FormCard>
        </>
      ) : null}

      <SectionHeader title="Kết quả" />
      <FormCard>
        <ChoiceList<ScorePolicy>
          label="Học sinh xem điểm"
          value={form.scorePolicy}
          onChange={setScorePolicy}
          options={[
            { value: 'IMMEDIATE', label: 'Ngay sau khi nộp' },
            {
              value: 'AFTER_CLOSE',
              label: 'Sau khi đóng đề',
              hint: closeLocked ? 'Cần đặt thời điểm đóng đề' : undefined,
              disabled: closeLocked,
            },
            { value: 'HIDDEN', label: 'Không cho xem', hint: 'Chỉ giáo viên thấy điểm' },
          ]}
        />
        <ChoiceList<ReviewPolicy>
          label="Học sinh xem lại bài (đáp án đúng, lời giải)"
          value={form.reviewPolicy}
          onChange={(v) => set('reviewPolicy', v)}
          options={reviewOptions}
        />
        {form.reviewPolicy === 'AFTER_TIME' ? (
          <DateTimeField
            label="Cho xem lại từ"
            value={form.reviewAt}
            onChange={(v) => set('reviewAt', v)}
            emptyLabel="chưa chọn"
          />
        ) : null}
      </FormCard>

      <SectionHeader title="Nâng cao" />
      <FormCard>
        <Stepper
          label="Số lần làm tối đa"
          hint={
            teacherExam ? 'Tính bài làm chính thức, không tính ôn tập' : 'Bài của vòng thi: 1 lần'
          }
          value={form.maxAttempts}
          onChange={(v) => set('maxAttempts', v)}
          min={1}
          max={10}
          disabled={!teacherExam}
        />
        <SwitchRow
          label="Xáo trộn thứ tự câu hỏi"
          hint="Mỗi lượt làm một thứ tự khác"
          value={form.shuffleQuestions}
          onChange={(v) => set('shuffleQuestions', v)}
        />
        <SwitchRow
          label="Xáo trộn thứ tự đáp án"
          value={form.shuffleChoices}
          onChange={(v) => set('shuffleChoices', v)}
        />
        <SwitchRow
          label="Cho ôn tập sau khi nộp"
          hint="Làm lại không tính điểm, khi đã được xem lại bài"
          value={form.allowPractice}
          onChange={(v) => set('allowPractice', v)}
        />
      </FormCard>

      {teacherExam ? (
        <>
          <SectionHeader title="Chống gian lận" />
          <FormCard>
            <SwitchRow
              label="Chặn chụp / quay màn hình"
              hint="Chỉ có tác dụng trên điện thoại (Android, iOS)"
              value={form.preventScreenshot}
              onChange={(v) => set('preventScreenshot', v)}
            />
            <Stepper
              label="Tự nộp khi rời ứng dụng quá"
              hint={
                form.maxLeaves === 0
                  ? '0 = không tự nộp, chỉ ghi số lần rời để giáo viên xem'
                  : `Rời ứng dụng lần thứ ${form.maxLeaves + 1} thì bài tự nộp`
              }
              value={form.maxLeaves}
              onChange={(v) => set('maxLeaves', v)}
              min={0}
              max={10}
              unit="lần"
            />
          </FormCard>
        </>
      ) : null}

      <View style={styles.summary} accessibilityLabel={`Tóm tắt: ${summary.join(' ')}`}>
        <Text style={styles.summaryTitle}>Học sinh sẽ:</Text>
        {summary.map((l) => (
          <Text key={l} style={styles.summaryLine}>
            • {l}
          </Text>
        ))}
      </View>

      {formError ? <ErrorBlock message={formError} /> : null}
      <Button title="Lưu cài đặt" onPress={() => void submit()} loading={saveState.isLoading} />
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  summary: {
    gap: 4,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
  },
  summaryTitle: { fontSize: 14, fontWeight: '700', color: colors.primaryDark },
  summaryLine: { fontSize: 14, color: colors.text, lineHeight: 20 },
});
