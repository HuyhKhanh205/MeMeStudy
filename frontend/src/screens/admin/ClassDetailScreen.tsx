import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import { FieldLabel, FormCard } from '../../components/teacher/form';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  ScoreBadge,
  SectionHeader,
  teacherStyles,
} from '../../components/teacher/ui';
import type { TeacherStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useCreateStudentsMutation,
  useDeleteClassMutation,
  useGetClassDetailQuery,
  useRegenerateClassCodeMutation,
  useRemoveClassMemberMutation,
  useRenameClassMutation,
} from '../../store/api';
import { colors, radius, spacing } from '../../theme';
import type { ClassMember, CreatedStudent } from '../../types';
import { confirm, showAlert } from '../../utils/confirm';
import { buildCsv, safeFileName, shareCsv } from '../../utils/exportCsv';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ClassDetail'>;

const MAX_BULK = 60;

/** Một tên mỗi dòng → danh sách tên (bỏ dòng trống, bỏ số thứ tự "1." ở đầu). */
function parseNames(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\d{1,3}[.)\-\s]+/, '').trim())
    .filter((l) => l.length > 0);
}

/** Chi tiết lớp: mã tham gia, học sinh, tạo tài khoản hàng loạt, đề đã giao, đổi tên / xoá lớp. */
export default function ClassDetailScreen({ route, navigation }: Props) {
  const { classId } = route.params;
  const { data, error, isLoading, isFetching, refetch } = useGetClassDetailQuery(classId);
  const [regenerate, regenState] = useRegenerateClassCodeMutation();
  const [removeMember] = useRemoveClassMemberMutation();
  const [createStudents, createState] = useCreateStudentsMutation();
  const [renameClass, renameState] = useRenameClassMutation();
  const [deleteClass, deleteState] = useDeleteClassMutation();

  const [namesText, setNamesText] = useState('');
  const [created, setCreated] = useState<CreatedStudent[] | null>(null);
  const [newName, setNewName] = useState<string | null>(null);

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
        <ErrorBlock message={queryErrorMessage(error) ?? 'Không tải được lớp.'} onRetry={refetch} />
      </Page>
    );
  }

  const fail = (e: unknown, fallback: string) =>
    void showAlert('Không thực hiện được', queryErrorMessage(e) ?? fallback);

  const onRegenerate = async () => {
    const ok = await confirm(
      'Đổi mã lớp?',
      'Mã cũ hết hiệu lực ngay. Học sinh đã trong lớp không bị ảnh hưởng.',
      { confirmText: 'Đổi mã' },
    );
    if (!ok) return;
    const r = await regenerate(classId);
    if ('error' in r && r.error) fail(r.error, 'Không đổi được mã.');
  };

  const onRemove = async (m: ClassMember) => {
    const ok = await confirm(
      'Bỏ khỏi lớp?',
      `${m.fullName} sẽ không còn thấy các đề giao riêng cho lớp này. Tài khoản và bài đã làm vẫn giữ nguyên.`,
      { confirmText: 'Bỏ khỏi lớp', destructive: true },
    );
    if (!ok) return;
    const r = await removeMember({ id: classId, userId: m.userId });
    if ('error' in r && r.error) fail(r.error, 'Không bỏ được học sinh.');
  };

  const names = parseNames(namesText);
  const onCreateStudents = async () => {
    if (names.length === 0) {
      void showAlert('Chưa có tên', 'Nhập họ tên học sinh, mỗi dòng một bạn.');
      return;
    }
    if (names.length > MAX_BULK) {
      void showAlert('Nhiều quá', `Mỗi lần tạo tối đa ${MAX_BULK} tài khoản.`);
      return;
    }
    const r = await createStudents({ id: classId, names });
    if ('error' in r && r.error) return fail(r.error, 'Không tạo được tài khoản.');
    if ('data' in r && r.data) {
      setCreated(r.data);
      setNamesText('');
    }
  };

  const exportAccounts = async () => {
    if (!created) return;
    const rows = [
      ['STT', 'Họ và tên', 'Tên đăng nhập', 'Mật khẩu', 'Lớp'],
      ...created.map((s, i) => [i + 1, s.fullName, s.username, s.password, data.name]),
    ];
    try {
      await shareCsv(`tai-khoan-${safeFileName(data.name)}`, buildCsv(rows));
    } catch (e) {
      void showAlert('Không xuất được file', e instanceof Error ? e.message : 'Có lỗi xảy ra.');
    }
  };

  const onRename = async () => {
    const n = (newName ?? '').trim();
    if (!n) return;
    const r = await renameClass({ id: classId, name: n });
    if ('error' in r && r.error) return fail(r.error, 'Không đổi được tên.');
    setNewName(null);
    navigation.setParams({ name: n });
  };

  const onDelete = async () => {
    const ok = await confirm(
      'Xoá lớp?',
      `Xoá "${data.name}". Tài khoản học sinh và bài đã làm vẫn giữ nguyên; đề chỉ giao cho lớp này sẽ hiện lại với mọi học sinh.`,
      { confirmText: 'Xoá lớp', destructive: true },
    );
    if (!ok) return;
    const r = await deleteClass(classId);
    if ('error' in r && r.error) return fail(r.error, 'Không xoá được lớp.');
    navigation.goBack();
  };

  return (
    <Page onRefresh={refetch} refreshing={isFetching}>
      <View
        style={styles.codeBox}
        accessible
        accessibilityLabel={`Mã lớp ${data.code.split('').join(' ')}`}
      >
        <Text style={styles.codeLabel}>Mã tham gia lớp</Text>
        <Text style={styles.code} selectable>
          {data.code}
        </Text>
        <Text style={teacherStyles.muted}>
          Học sinh vào tab Cá nhân → “Lớp của em” → nhập mã này.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void onRegenerate()}
          disabled={regenState.isLoading}
          style={({ pressed }) => [styles.linkBtn, pressed && styles.dim]}
        >
          <Ionicons name="refresh" size={16} color={colors.primary} />
          <Text style={styles.link}>Đổi mã</Text>
        </Pressable>
      </View>

      <SectionHeader title={`Học sinh (${data.memberCount})`} />
      {data.members.length === 0 ? (
        <EmptyState
          icon="person-add-outline"
          title="Lớp chưa có học sinh"
          message="Gửi mã lớp cho học sinh hoặc tạo tài khoản hàng loạt bên dưới."
        />
      ) : (
        <RowGroup>
          {data.members.map((m) => (
            <Row
              key={m.userId}
              title={m.fullName}
              subtitle={`@${m.username} · ${m.submissionCount > 0 ? `${m.submissionCount} bài đã nộp` : 'chưa nộp bài'}`}
              leading={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Bỏ ${m.fullName} khỏi lớp`}
                  onPress={() => void onRemove(m)}
                  hitSlop={8}
                >
                  <Ionicons name="remove-circle-outline" size={22} color={colors.danger} />
                </Pressable>
              }
              trailing={<ScoreBadge score={m.averageScore} />}
            />
          ))}
        </RowGroup>
      )}

      <SectionHeader title="Tạo tài khoản hàng loạt" />
      <FormCard>
        <FieldLabel
          label="Họ tên học sinh, mỗi dòng một bạn"
          hint="Máy tạo tên đăng nhập (bỏ dấu) và mật khẩu 6 số, tự cho vào lớp. Có thể dán danh sách từ Excel."
        />
        <TextInput
          style={styles.textarea}
          value={namesText}
          onChangeText={setNamesText}
          multiline
          placeholder={'Nguyễn Văn An\nTrần Thị Bình\nLê Văn Đức'}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Danh sách họ tên học sinh"
        />
        <Button
          title={names.length > 0 ? `Tạo ${names.length} tài khoản` : 'Tạo tài khoản'}
          onPress={() => void onCreateStudents()}
          loading={createState.isLoading}
          disabled={names.length === 0}
        />
      </FormCard>

      {created ? (
        <View style={styles.createdBox}>
          <Text style={styles.createdTitle}>Đã tạo {created.length} tài khoản</Text>
          <Text style={teacherStyles.muted}>
            Mật khẩu chỉ hiện MỘT lần này — hãy xuất file hoặc chép lại trước khi rời màn.
          </Text>
          <RowGroup>
            {created.map((s) => (
              <Row
                key={s.userId}
                title={s.fullName}
                subtitle={`${s.username}  ·  mật khẩu ${s.password}`}
              />
            ))}
          </RowGroup>
          <Button
            title="Xuất danh sách (Excel)"
            variant="secondary"
            onPress={() => void exportAccounts()}
          />
          <Button title="Đã lưu, ẩn danh sách" variant="ghost" onPress={() => setCreated(null)} />
        </View>
      ) : null}

      <SectionHeader title={`Đề đã giao cho lớp (${data.examCount})`} />
      {data.exams.length === 0 ? (
        <Text style={teacherStyles.muted}>
          Chưa giao đề riêng. Vào chi tiết đề → Cài đặt → “Giao cho lớp”.
        </Text>
      ) : (
        <RowGroup>
          {data.exams.map((e) => (
            <Row
              key={e.examId}
              title={e.title}
              onPress={() =>
                navigation.navigate('ExamDetail', {
                  examId: e.examId,
                  title: e.title,
                })
              }
            />
          ))}
        </RowGroup>
      )}

      <SectionHeader title="Lớp" />
      <FormCard>
        <TextField
          label="Tên lớp"
          value={newName ?? data.name}
          onChangeText={setNewName}
          maxLength={80}
        />
        {newName !== null && newName.trim() !== data.name ? (
          <Button
            title="Lưu tên lớp"
            onPress={() => void onRename()}
            loading={renameState.isLoading}
          />
        ) : null}
        <Button
          title="Xoá lớp"
          variant="danger"
          onPress={() => void onDelete()}
          loading={deleteState.isLoading}
        />
      </FormCard>
    </Page>
  );
}

const styles = StyleSheet.create({
  codeBox: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  codeLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  code: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: 6,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: spacing.xs,
  },
  link: { fontSize: 14, fontWeight: '600', color: colors.primary },
  dim: { opacity: 0.6 },
  textarea: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.sm,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  createdBox: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.success,
    backgroundColor: '#F0FDF4',
  },
  createdTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
});
