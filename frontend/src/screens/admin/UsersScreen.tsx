import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import { ChoiceList, FormCard } from '../../components/teacher/form';
import {
  Badge,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  SearchBox,
  Segmented,
  teacherStyles,
  type Tone,
} from '../../components/teacher/ui';
import type { AdminStackParamList, AdminTabParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useCreateAdminUserMutation,
  useGetAdminUsersQuery,
} from '../../store/api';
import { spacing } from '../../theme';
import type { AccountStatus, AdminUserRow, Role } from '../../types';
import { showAlert } from '../../utils/confirm';

type Props = CompositeScreenProps<
  BottomTabScreenProps<AdminTabParamList, 'Users'>,
  NativeStackScreenProps<AdminStackParamList>
>;

type Filter = 'PENDING' | 'TEACHER' | 'USER' | 'ADMIN' | 'LOCKED';

export const ROLE_LABEL: Record<Role, string> = {
  USER: 'Học sinh',
  TEACHER: 'Giáo viên',
  ADMIN: 'Quản trị',
};
export const STATUS_LABEL: Record<AccountStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Hoạt động', tone: 'success' },
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  LOCKED: { label: 'Bị khoá', tone: 'danger' },
};

function subtitle(u: AdminUserRow): string {
  const parts = [`@${u.username}`, ROLE_LABEL[u.role]];
  if (u.role === 'USER') {
    if (u.className) parts.push(u.className);
    parts.push(`${u.submissionCount} bài nộp`);
  } else {
    parts.push(`${u.examCount} đề · ${u.classCount} lớp`);
  }
  return parts.join(' · ');
}

/** Quản lý tài khoản: duyệt giáo viên, xem / khoá tài khoản, tạo tài khoản giáo viên / quản trị. */
export default function UsersScreen({ navigation, route }: Props) {
  const [filter, setFilter] = useState<Filter>(
    route.params?.status === 'PENDING' ? 'PENDING' : 'TEACHER',
  );
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'TEACHER' | 'ADMIN'>('TEACHER');
  const [create, createState] = useCreateAdminUserMutation();

  const params =
    filter === 'PENDING' || filter === 'LOCKED'
      ? { status: filter as AccountStatus, q: query.trim() || undefined }
      : { role: filter as Role, q: query.trim() || undefined };
  const { data, error, isLoading, isFetching, refetch } = useGetAdminUsersQuery(params, {
    refetchOnMountOrArgChange: true,
  });

  const submit = async () => {
    const r = await create({ fullName: fullName.trim(), username: username.trim(), role });
    if ('error' in r && r.error) {
      void showAlert('Không tạo được', queryErrorMessage(r.error) ?? 'Có lỗi xảy ra.');
      return;
    }
    if ('data' in r && r.data) {
      await showAlert(
        'Đã tạo tài khoản',
        `Tên đăng nhập: ${r.data.user.username}\nMật khẩu tạm: ${r.data.password}\n\nMật khẩu chỉ hiện một lần — hãy gửi cho người dùng và nhắc họ đổi mật khẩu.`,
      );
      setFullName('');
      setUsername('');
      setCreating(false);
    }
  };

  return (
    <Page onRefresh={refetch} refreshing={isFetching && !isLoading}>
      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          {
            value: 'PENDING',
            label: `Chờ duyệt${data?.pendingCount ? ` (${data.pendingCount})` : ''}`,
          },
          { value: 'TEACHER', label: 'Giáo viên' },
          { value: 'USER', label: 'Học sinh' },
          { value: 'ADMIN', label: 'Quản trị' },
          { value: 'LOCKED', label: 'Bị khoá' },
        ]}
      />
      <SearchBox
        value={query}
        onChangeText={setQuery}
        placeholder="Tìm theo tên hoặc tên đăng nhập"
      />

      {creating ? (
        <FormCard>
          <Text style={styles.formTitle}>Tạo tài khoản</Text>
          <TextField
            label="Họ và tên"
            value={fullName}
            onChangeText={setFullName}
            maxLength={120}
          />
          <TextField
            label="Tên đăng nhập (chữ không dấu, số, . _ -)"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={50}
          />
          <ChoiceList<'TEACHER' | 'ADMIN'>
            label="Vai trò"
            value={role}
            onChange={setRole}
            options={[
              { value: 'TEACHER', label: 'Giáo viên', hint: 'Soạn đề, quản lý lớp của mình' },
              { value: 'ADMIN', label: 'Quản trị viên', hint: 'Toàn quyền hệ thống' },
            ]}
          />
          <Text style={teacherStyles.muted}>
            Mật khẩu tạm được tạo tự động và chỉ hiện một lần. Học sinh tự đăng ký hoặc được giáo
            viên tạo theo lớp.
          </Text>
          <Button
            title="Tạo tài khoản"
            onPress={() => void submit()}
            loading={createState.isLoading}
          />
          <Button title="Huỷ" variant="ghost" onPress={() => setCreating(false)} />
        </FormCard>
      ) : (
        <Button
          title="+ Tạo tài khoản giáo viên / quản trị"
          variant="secondary"
          onPress={() => setCreating(true)}
        />
      )}

      {isLoading ? <LoadingBlock /> : null}
      {error ? (
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được danh sách.'}
          onRetry={refetch}
        />
      ) : null}
      {data && data.users.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={filter === 'PENDING' ? 'Không có tài khoản chờ duyệt' : 'Không có tài khoản nào'}
        />
      ) : null}
      {data && data.users.length > 0 ? (
        <>
          <Text style={teacherStyles.muted}>
            {data.total} tài khoản
            {data.total > data.users.length ? ` · hiện ${data.users.length} đầu tiên` : ''}
          </Text>
          <RowGroup>
            {data.users.map((u) => (
              <Row
                key={u.id}
                title={u.fullName}
                subtitle={subtitle(u)}
                trailing={
                  <View style={styles.badge}>
                    <Badge
                      label={STATUS_LABEL[u.status].label}
                      tone={STATUS_LABEL[u.status].tone}
                    />
                  </View>
                }
                onPress={() =>
                  navigation.navigate('UserDetail', { userId: u.id, name: u.fullName })
                }
              />
            ))}
          </RowGroup>
        </>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  formTitle: { fontSize: 16, fontWeight: '700' },
  badge: { marginLeft: spacing.xs },
});
