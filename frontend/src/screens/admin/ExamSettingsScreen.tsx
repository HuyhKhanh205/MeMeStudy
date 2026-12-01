import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import ExamSettingsFields, { validateSettings } from '../../components/teacher/ExamSettingsFields';
import { FormCard, Stepper } from '../../components/teacher/form';
import {
  ErrorBlock,
  LoadingBlock,
  Page,
  SectionHeader,
  teacherStyles,
} from '../../components/teacher/ui';
import type { TeacherStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useGetExamDetailQuery,
  useUpdateExamSettingsMutation,
} from '../../store/api';
import { spacing } from '../../theme';
import type { ExamSettingsUpdate } from '../../types';
import { showAlert } from '../../utils/confirm';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ExamSettings'>;

/**
 * Cài đặt đề: thời gian, ẩn/hiện, lịch mở/đóng, xem điểm, xem lại, số lần làm, xáo trộn, ôn tập, chống gian lận.
 * Bài của vòng thi (chỉ quản trị viên mở được): như đề giáo viên trừ ẩn/hiện, giao lớp và số lần làm.
 */
export default function ExamSettingsScreen({ route, navigation }: Props) {
  const { examId } = route.params;
  const { data, error, isLoading, refetch } = useGetExamDetailQuery(examId);
  const [save, saveState] = useUpdateExamSettingsMutation();
  // Chỉ lưu bản đã sửa; chưa sửa gì thì dùng thẳng cài đặt từ máy chủ
  const [edited, setForm] = useState<ExamSettingsUpdate | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <Page>
        <LoadingBlock />
      </Page>
    );
  }
  const form: ExamSettingsUpdate | null =
    edited ??
    (data ? { title: data.exam.title, durationMinutes: data.exam.durationMinutes, ...data.settings } : null);
  if (!data || !form) {
    return (
      <Page>
        <ErrorBlock message={queryErrorMessage(error) ?? 'Không tải được đề.'} onRetry={refetch} />
      </Page>
    );
  }
  const teacherExam = data.exam.source === 'TEACHER';

  const submit = async () => {
    setFormError(null);
    const f = form;
    if (!f.title.trim()) return setFormError('Tên đề không được để trống.');
    const invalid = validateSettings(f);
    if (invalid) return setFormError(invalid);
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

  return (
    <Page>
      <View style={styles.head}>
        <Text style={teacherStyles.title}>{data.exam.title}</Text>
        <Text style={teacherStyles.muted}>
          {teacherExam
            ? 'Đề giáo viên giao — chỉnh được mọi cài đặt.'
            : 'Bài của vòng thi — luôn hiện và mở theo tiến độ vòng, làm chính thức 1 lần; lịch, kết quả, xáo trộn, ôn tập và chống gian lận chỉnh được như đề giáo viên.'}
        </Text>
      </View>

      <SectionHeader title="Thông tin" />
      <FormCard>
        <TextField
          label="Tên đề"
          value={form.title}
          onChangeText={(t) => setForm({ ...form, title: t })}
          maxLength={180}
        />
        <Stepper
          label="Thời gian làm bài"
          hint="Hết giờ ứng dụng tự nộp bài"
          value={form.durationMinutes}
          onChange={(v) => setForm({ ...form, durationMinutes: v })}
          min={1}
          max={180}
          step={5}
          unit="phút"
        />
      </FormCard>

      <ExamSettingsFields
        form={form}
        onChange={setForm}
        kind={teacherExam ? 'teacher' : 'round'}
        examId={examId}
      />

      {formError ? <ErrorBlock message={formError} /> : null}
      <Button title="Lưu cài đặt" onPress={() => void submit()} loading={saveState.isLoading} />
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
});
