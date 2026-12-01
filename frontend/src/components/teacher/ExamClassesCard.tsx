import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  queryErrorMessage,
  useGetClassesQuery,
  useGetExamClassesQuery,
  useSetExamClassesMutation,
} from '../../store/api';
import { colors, radius, spacing } from '../../theme';
import Button from '../Button';
import { FieldLabel, FormCard } from './form';

/**
 * Giao đề cho lớp: chọn lớp rồi bấm Lưu (lưu riêng, không cần bấm “Lưu cài đặt”).
 * Không chọn lớp nào = học sinh ở mọi lớp của giáo viên tạo đề thấy đề (học sinh chưa vào lớp không thấy).
 */
export default function ExamClassesCard({ examId }: { examId: number }) {
  const classes = useGetClassesQuery();
  const current = useGetExamClassesQuery(examId);
  const [save, saveState] = useSetExamClassesMutation();
  // Bản đang chọn (null = chưa sửa → dùng danh sách từ máy chủ)
  const [draft, setDraft] = useState<number[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const selected = draft ?? current.data ?? [];
  const dirty =
    draft !== null &&
    (draft.length !== (current.data ?? []).length ||
      draft.some((id) => !(current.data ?? []).includes(id)));

  const toggle = (id: number) => {
    setMessage(null);
    setDraft(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  const submit = async () => {
    const r = await save({ examId, classIds: selected });
    if ('error' in r && r.error) {
      setMessage(queryErrorMessage(r.error) ?? 'Không lưu được.');
      return;
    }
    setDraft(null);
    setMessage(
      selected.length === 0
        ? 'Đã lưu: học sinh ở mọi lớp của bạn thấy đề.'
        : `Đã lưu: giao cho ${selected.length} lớp.`,
    );
  };

  const list = classes.data ?? [];
  return (
    <FormCard>
      <FieldLabel
        label="Giao cho lớp"
        hint={
          selected.length === 0
            ? 'Chưa chọn lớp nào — học sinh ở mọi lớp của bạn thấy đề (học sinh chưa vào lớp không thấy).'
            : `Chỉ học sinh trong ${selected.length} lớp đã chọn thấy và làm được đề.`
        }
      />
      {classes.isLoading || current.isLoading ? (
        <Text style={styles.muted}>Đang tải lớp…</Text>
      ) : list.length === 0 ? (
        <Text style={styles.muted}>Bạn chưa có lớp nào. Tạo lớp ở tab “Lớp”.</Text>
      ) : (
        <View style={styles.list}>
          {list.map((c) => {
            const on = selected.includes(c.id);
            return (
              <Pressable
                key={c.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${c.name}, ${c.memberCount} học sinh`}
                onPress={() => toggle(c.id)}
                style={({ pressed }) => [
                  styles.item,
                  on && styles.itemOn,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={on ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={on ? colors.primary : colors.textMuted}
                />
                <Text style={styles.itemText}>{c.name}</Text>
                <Text style={styles.muted}>{c.memberCount} HS</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {message ? <Text style={styles.muted}>{message}</Text> : null}
      {dirty ? (
        <Button
          title="Lưu lớp được giao"
          onPress={() => void submit()}
          loading={saveState.isLoading}
        />
      ) : null}
    </FormCard>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 13, color: colors.textMuted },
  list: { gap: spacing.xs },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  itemOn: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  itemText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  pressed: { opacity: 0.7 },
});
