import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import { FormCard, SwitchRow } from '../../components/teacher/form';
import {
  Badge,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  SectionHeader,
  teacherStyles,
} from '../../components/teacher/ui';
import type { AdminStackParamList, AdminTabParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useActivateSeasonMutation,
  useCreateSeasonMutation,
  useGetAdminSeasonsQuery,
} from '../../store/api';
import { spacing } from '../../theme';
import type { AdminSeason } from '../../types';
import { confirm, showAlert } from '../../utils/confirm';

type Props = CompositeScreenProps<
  BottomTabScreenProps<AdminTabParamList, 'Seasons'>,
  NativeStackScreenProps<AdminStackParamList>
>;

const STATUS: Record<string, string> = {
  ACTIVE: 'Đang diễn ra',
  ARCHIVED: 'Đã kết thúc',
  UPCOMING: 'Sắp tới',
};

/** Đợt thi & vòng thi: chọn đợt đang diễn ra, tạo đợt mới (nhân bản vòng), mở / khoá / sửa vòng. */
export default function SeasonsScreen({ navigation }: Props) {
  const { data, error, isLoading, isFetching, refetch } = useGetAdminSeasonsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [activate, activateState] = useActivateSeasonMutation();
  const [create, createState] = useCreateSeasonMutation();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ id: '', name: '', startDate: '', endDate: '', copy: true });

  const active = data?.find((s) => s.status === 'ACTIVE');

  const onActivate = async (s: AdminSeason) => {
    const ok = await confirm(
      'Chọn đợt đang diễn ra?',
      `Học sinh sẽ thấy các vòng của "${s.name}". ${active ? `"${active.name}" chuyển sang đã kết thúc (kết quả vẫn giữ trong Lịch sử).` : ''}`,
      { confirmText: 'Chọn đợt này' },
    );
    if (!ok) return;
    const r = await activate(s.id);
    if ('error' in r && r.error)
      void showAlert('Không thực hiện được', queryErrorMessage(r.error) ?? 'Có lỗi xảy ra.');
  };

  const onCreate = async () => {
    const r = await create({
      id: form.id.trim(),
      name: form.name.trim(),
      startDate: form.startDate.trim(),
      endDate: form.endDate.trim(),
      copyFrom: form.copy && active ? active.id : undefined,
    });
    if ('error' in r && r.error) {
      void showAlert('Không tạo được', queryErrorMessage(r.error) ?? 'Có lỗi xảy ra.');
      return;
    }
    setCreating(false);
    setForm({ id: '', name: '', startDate: '', endDate: '', copy: true });
    void showAlert(
      'Đã tạo đợt thi',
      'Đợt mới ở trạng thái "Sắp tới". Kiểm tra vòng / bài rồi bấm "Chọn làm đợt đang diễn ra".',
    );
  };

  if (isLoading) {
    return (
      <Page>
        <LoadingBlock />
      </Page>
    );
  }

  return (
    <Page onRefresh={refetch} refreshing={isFetching}>
      {error ? (
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được đợt thi.'}
          onRetry={refetch}
        />
      ) : null}

      {creating ? (
        <FormCard>
          <Text style={styles.formTitle}>Tạo đợt thi mới</Text>
          <TextField
            label="Mã đợt (vd 2027-2028)"
            value={form.id}
            onChangeText={(t) => setForm({ ...form, id: t })}
            maxLength={9}
          />
          <TextField
            label="Tên đợt"
            value={form.name}
            onChangeText={(t) => setForm({ ...form, name: t })}
            placeholder="Đợt thi 2027–2028"
            maxLength={120}
          />
          <View style={styles.row}>
            <View style={styles.flex}>
              <TextField
                label="Bắt đầu"
                value={form.startDate}
                onChangeText={(t) => setForm({ ...form, startDate: t })}
                placeholder="01/09/2027"
                maxLength={20}
              />
            </View>
            <View style={styles.flex}>
              <TextField
                label="Kết thúc"
                value={form.endDate}
                onChangeText={(t) => setForm({ ...form, endDate: t })}
                placeholder="31/05/2028"
                maxLength={20}
              />
            </View>
          </View>
          {active ? (
            <SwitchRow
              label={`Nhân bản vòng + bài từ "${active.name}"`}
              hint="Sao chép tên vòng, các bài và toàn bộ câu hỏi"
              value={form.copy}
              onChange={(v) => setForm({ ...form, copy: v })}
            />
          ) : null}
          <Button
            title="Tạo đợt thi"
            onPress={() => void onCreate()}
            loading={createState.isLoading}
          />
          <Button title="Huỷ" variant="ghost" onPress={() => setCreating(false)} />
        </FormCard>
      ) : (
        <Button title="+ Tạo đợt thi mới" variant="secondary" onPress={() => setCreating(true)} />
      )}

      {(data ?? []).map((s) => (
        <View key={s.id} style={styles.season}>
          <SectionHeader title={s.name} />
          <View style={styles.seasonHead}>
            <Badge
              label={STATUS[s.status] ?? s.status}
              tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}
            />
            <Text style={teacherStyles.muted}>
              {s.id}
              {s.startDate ? ` · ${s.startDate} – ${s.endDate}` : ''}
            </Text>
          </View>
          {s.rounds.length === 0 ? (
            <Text style={teacherStyles.muted}>Đợt này chưa có vòng nào.</Text>
          ) : (
            <RowGroup>
              {s.rounds.map((r) => (
                <Row
                  key={r.id}
                  title={`Vòng ${r.roundNumber}: ${r.title.replace(/^Vòng \d+\s*—\s*/, '')}`}
                  subtitle={`${r.exams.length} bài · ${r.exams.reduce((n, e) => n + e.questionCount, 0)} câu · ${r.durationMinutes} phút`}
                  trailing={r.locked ? <Badge label="Đang khoá" tone="danger" /> : undefined}
                  onPress={() => navigation.navigate('RoundEdit', { roundId: r.id })}
                />
              ))}
            </RowGroup>
          )}
          {s.status !== 'ACTIVE' ? (
            <Button
              title="Chọn làm đợt đang diễn ra"
              variant="ghost"
              onPress={() => void onActivate(s)}
              disabled={activateState.isLoading}
            />
          ) : null}
        </View>
      ))}
    </Page>
  );
}

const styles = StyleSheet.create({
  formTitle: { fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  season: { gap: spacing.sm },
  seasonHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
