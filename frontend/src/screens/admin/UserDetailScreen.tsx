import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import {
  Badge,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  SectionHeader,
  ScoreBadge,
  teacherStyles,
} from '../../components/teacher/ui';
import { useAuth } from '../../hooks/useAuth';
import type { AdminStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useGetAdminUserQuery,
  useResetUserPasswordMutation,
  useSetUserRoleMutation,
  useSetUserStatusMutation,
} from '../../store/api';
import { spacing } from '../../theme';
import type { Role } from '../../types';
import { confirm, showAlert } from '../../utils/confirm';
import { ROLE_LABEL, STATUS_LABEL } from './UsersScreen';

type Props = NativeStackScreenProps<AdminStackParamList, 'UserDetail'>;

/** Chi tiết một tài khoản: duyệt, khoá / mở khoá, đổi vai trò, đặt lại mật khẩu. */
export default function UserDetailScreen({ route, navigation }: Props) {
  const { userId } = route.params;
  const { user: me } = useAuth();
  const { data, error, isLoading, refetch } = useGetAdminUserQuery(userId);
  const [setStatus, statusState] = useSetUserStatusMutation();
  const [setRole, roleState] = useSetUserRoleMutation();
  const [reset, resetState] = useResetUserPasswordMutation();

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
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được tài khoản.'}
          onRetry={refetch}
        />
      </Page>
    );
  }

  const isMe = me?.id === data.id;
  const fail = (e: unknown) =>
    void showAlert('Không thực hiện được', queryErrorMessage(e) ?? 'Có lỗi xảy ra.');

  const changeStatus = async (status: 'ACTIVE' | 'LOCKED') => {
    const verb = status === 'LOCKED' ? 'Khoá' : data.status === 'PENDING' ? 'Duyệt' : 'Mở khoá';
    const ok = await confirm(
      `${verb} tài khoản?`,
      status === 'LOCKED'
        ? `${data.fullName} sẽ bị đăng xuất ở mọi thiết bị và không đăng nhập được nữa.`
        : `${data.fullName} sẽ dùng được tài khoản${data.role === 'TEACHER' ? ' với quyền giáo viên' : ''}.`,
      { confirmText: verb, destructive: status === 'LOCKED' },
    );
    if (!ok) return;
    const r = await setStatus({ id: data.id, status });
    if ('error' in r && r.error) fail(r.error);
  };

  const changeRole = async (role: Role) => {
    const ok = await confirm(
      'Đổi vai trò?',
      `${data.fullName}: ${ROLE_LABEL[data.role]} → ${ROLE_LABEL[role]}.`,
      { confirmText: 'Đổi vai trò' },
    );
    if (!ok) return;
    const r = await setRole({ id: data.id, role });
    if ('error' in r && r.error) fail(r.error);
  };

  const resetPassword = async () => {
    const ok = await confirm(
      'Đặt lại mật khẩu?',
      `Mật khẩu cũ của ${data.fullName} sẽ không dùng được nữa. Mật khẩu tạm mới chỉ hiện một lần.`,
      { confirmText: 'Đặt lại' },
    );
    if (!ok) return;
    const r = await reset(data.id);
    if ('error' in r && r.error) return fail(r.error);
    if ('data' in r && r.data) {
      void showAlert(
        'Mật khẩu tạm mới',
        `@${data.username}: ${r.data.password}\n\nHãy gửi cho người dùng và nhắc đổi mật khẩu.`,
      );
    }
  };

  const busy = statusState.isLoading || roleState.isLoading || resetState.isLoading;
  const st = STATUS_LABEL[data.status];

  return (
    <Page onRefresh={refetch} refreshing={false}>
      <View style={styles.head}>
        <Text style={teacherStyles.title}>{data.fullName}</Text>
        <Text style={teacherStyles.muted}>
          @{data.username} · {ROLE_LABEL[data.role]}
          {data.className ? ` · ${data.className}` : ''}
        </Text>
        <View style={styles.badges}>
          <Badge label={st.label} tone={st.tone} />
          {isMe ? <Badge label="Tài khoản của bạn" /> : null}
        </View>
      </View>

      {isMe ? (
        <Text style={teacherStyles.muted}>
          Bạn không thể tự khoá hoặc tự đổi vai trò của chính mình.
        </Text>
      ) : (
        <View style={styles.actions}>
          {data.status === 'PENDING' ? (
            <Button
              title="Duyệt tài khoản giáo viên"
              onPress={() => void changeStatus('ACTIVE')}
              disabled={busy}
            />
          ) : null}
          {data.status === 'LOCKED' ? (
            <Button title="Mở khoá" onPress={() => void changeStatus('ACTIVE')} disabled={busy} />
          ) : (
            <Button
              title="Khoá tài khoản"
              variant="danger"
              onPress={() => void changeStatus('LOCKED')}
              disabled={busy}
            />
          )}
          <Button
            title="Đặt lại mật khẩu"
            variant="secondary"
            onPress={() => void resetPassword()}
            disabled={busy}
          />
        </View>
      )}

      {!isMe ? (
        <>
          <SectionHeader title="Vai trò" />
          <RowGroup>
            {(['USER', 'TEACHER', 'ADMIN'] as Role[]).map((r) => (
              <Row
                key={r}
                title={ROLE_LABEL[r]}
                subtitle={
                  r === data.role
                    ? 'Vai trò hiện tại'
                    : r === 'ADMIN'
                      ? 'Toàn quyền hệ thống'
                      : r === 'TEACHER'
                        ? 'Soạn đề, quản lý lớp của mình'
                        : 'Làm bài, luyện tập'
                }
                trailing={r === data.role ? <Badge label="Hiện tại" tone="primary" /> : undefined}
                onPress={r === data.role || busy ? undefined : () => void changeRole(r)}
              />
            ))}
          </RowGroup>
        </>
      ) : null}

      <SectionHeader title={`Lớp (${data.classes.length})`} />
      {data.classes.length === 0 ? (
        <Text style={teacherStyles.muted}>Chưa ở lớp nào.</Text>
      ) : (
        <RowGroup>
          {data.classes.map((c) => (
            <Row
              key={`${c.relation}-${c.id}`}
              title={c.name}
              subtitle={c.relation === 'TEACHER' ? 'Giáo viên chủ lớp' : 'Học sinh trong lớp'}
              onPress={() => navigation.navigate('ClassDetail', { classId: c.id, name: c.name })}
            />
          ))}
        </RowGroup>
      )}

      {data.exams.length > 0 ? (
        <>
          <SectionHeader title={`Đề đã tạo (${data.exams.length})`} />
          <RowGroup>
            {data.exams.map((e) => (
              <Row
                key={e.examId}
                title={e.title}
                onPress={() =>
                  navigation.navigate('ExamDetail', { examId: e.examId, title: e.title })
                }
              />
            ))}
          </RowGroup>
        </>
      ) : null}

      <SectionHeader title={`Bài làm gần đây (${data.submissionCount} bài chính thức)`} />
      {data.recentAttempts.length === 0 ? (
        <Text style={teacherStyles.muted}>Chưa làm bài nào.</Text>
      ) : (
        <RowGroup>
          {data.recentAttempts.map((a) => (
            <Row
              key={a.attemptId}
              title={a.examTitle}
              subtitle={`${a.mode === 'practice' ? 'Ôn tập' : 'Chính thức'} · ${a.submittedAt.slice(0, 10)}`}
              trailing={<ScoreBadge score={a.score} />}
            />
          ))}
        </RowGroup>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  badges: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  actions: { gap: spacing.sm },
});
