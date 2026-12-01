import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import { FormCard, Stepper, SwitchRow } from '../../components/teacher/form';
import {
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  SectionHeader,
  teacherStyles,
} from '../../components/teacher/ui';
import type { AdminStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useGetAdminSeasonsQuery,
  useUpdateRoundMutation,
} from '../../store/api';
import { spacing } from '../../theme';
import type { AdminRound, UpdateRoundRequest } from '../../types';
import { showAlert } from '../../utils/confirm';

type Props = NativeStackScreenProps<AdminStackParamList, 'RoundEdit'>;

/** Sửa một vòng thi: tên, mô tả, thời gian, tạm khoá với mọi học sinh; mở sửa câu / cài đặt từng bài. */
export default function RoundEditScreen({ route, navigation }: Props) {
  const { data, error, isLoading, refetch } = useGetAdminSeasonsQuery();
  const round = data?.flatMap((s) => s.rounds).find((r) => r.id === route.params.roundId);

  if (isLoading) {
    return (
      <Page>
        <LoadingBlock />
      </Page>
    );
  }
  if (!round) {
    return (
      <Page>
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tìm thấy vòng.'}
          onRetry={refetch}
        />
      </Page>
    );
  }
  // Tách thân màn để bản nháp khởi tạo đúng một lần từ dữ liệu đã tải
  return (
    <Editor
      round={round}
      onOpenExam={(id, title) => navigation.navigate('ExamDetail', { examId: id, title })}
    />
  );
}

function Editor({
  round,
  onOpenExam,
}: {
  round: AdminRound;
  onOpenExam: (id: number, title: string) => void;
}) {
  const [form, setForm] = useState<UpdateRoundRequest>(() => ({
    title: round.title,
    description: round.description ?? '',
    durationMinutes: round.durationMinutes,
    locked: round.locked,
  }));
  const [save, saveState] = useUpdateRoundMutation();

  const submit = async () => {
    if (!form.title.trim()) {
      void showAlert('Thiếu tên vòng', 'Hãy nhập tên vòng.');
      return;
    }
    const r = await save({ id: round.id, body: { ...form, title: form.title.trim() } });
    if ('error' in r && r.error) {
      void showAlert('Không lưu được', queryErrorMessage(r.error) ?? 'Có lỗi xảy ra.');
      return;
    }
    void showAlert(
      'Đã lưu vòng',
      form.locked
        ? 'Vòng đang tạm khoá với mọi học sinh.'
        : 'Học sinh thấy thay đổi ở lần tải lại tiếp theo.',
    );
  };

  return (
    <Page>
      <View style={styles.head}>
        <Text style={teacherStyles.title}>{round.title}</Text>
        <Text style={teacherStyles.muted}>
          Đợt {round.seasonId} · vòng thứ {round.order}
        </Text>
      </View>

      <FormCard>
        <TextField
          label="Tên vòng"
          value={form.title}
          onChangeText={(t) => setForm({ ...form, title: t })}
          maxLength={180}
        />
        <TextField
          label="Mô tả"
          value={form.description}
          onChangeText={(t) => setForm({ ...form, description: t })}
          multiline
          maxLength={500}
        />
        <Stepper
          label="Thời gian làm mỗi bài"
          value={form.durationMinutes}
          onChange={(v) => setForm({ ...form, durationMinutes: v })}
          min={1}
          max={180}
          step={5}
          unit="phút"
        />
        <SwitchRow
          label="Tạm khoá vòng với mọi học sinh"
          hint={
            form.locked
              ? 'Học sinh không làm / ôn được bài nào của vòng này'
              : 'Vòng mở theo tiến độ của từng học sinh'
          }
          value={form.locked}
          onChange={(v) => setForm({ ...form, locked: v })}
        />
        <Button title="Lưu vòng" onPress={() => void submit()} loading={saveState.isLoading} />
      </FormCard>

      <SectionHeader title={`Bài của vòng (${round.exams.length})`} />
      <Text style={teacherStyles.muted}>
        Chạm để mở chi tiết bài: sửa câu hỏi, cài đặt (chỉ quản trị viên sửa được bài của vòng).
      </Text>
      <RowGroup>
        {round.exams.map((e) => (
          <Row
            key={e.id}
            title={`Bài ${e.order}: ${e.title.replace(/^Bài \d+:\s*/, '')}`}
            subtitle={`${e.questionCount} câu`}
            onPress={() => onOpenExam(e.id, e.title)}
          />
        ))}
      </RowGroup>
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
});
