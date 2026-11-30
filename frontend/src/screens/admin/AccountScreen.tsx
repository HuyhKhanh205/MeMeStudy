import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import { Page, Row, RowGroup, SectionHeader, teacherStyles } from '../../components/teacher/ui';
import { useAuth } from '../../hooks/useAuth';
import { colors, spacing } from '../../theme';
import { confirm, showAlert } from '../../utils/confirm';

/** Tài khoản giáo viên: thông tin, đổi mật khẩu, đăng xuất. */
export default function AccountScreen() {
  const { user, logout, changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submitPassword = async () => {
    setFormError(null);
    if (!current || !next) return setFormError('Nhập mật khẩu hiện tại và mật khẩu mới.');
    if (next.length < 6) return setFormError('Mật khẩu mới tối thiểu 6 ký tự.');
    if (next !== again) return setFormError('Nhập lại mật khẩu mới chưa khớp.');
    setSaving(true);
    try {
      await changePassword({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setAgain('');
      void showAlert('Đã đổi mật khẩu', 'Lần đăng nhập sau dùng mật khẩu mới.');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Không đổi được mật khẩu.');
    } finally {
      setSaving(false);
    }
  };

  const doLogout = async () => {
    if (
      await confirm('Đăng xuất?', 'Bạn sẽ quay về màn đăng nhập.', { confirmText: 'Đăng xuất' })
    ) {
      void logout();
    }
  };

  return (
    <Page>
      <View style={styles.profile}>
        <View style={styles.avatar} accessibilityElementsHidden>
          <Text style={styles.avatarText}>
            {(user?.fullName ?? '?').trim().split(/\s+/).pop()?.[0] ?? '?'}
          </Text>
        </View>
        <View style={styles.flex}>
          <Text style={teacherStyles.title}>{user?.fullName}</Text>
          <Text style={teacherStyles.muted}>
            {user?.role === 'ADMIN' ? 'Quản trị viên' : 'Giáo viên'} · @{user?.username}
          </Text>
        </View>
      </View>

      <SectionHeader title="Thông tin" />
      <RowGroup>
        <Row title="Họ và tên" subtitle={user?.fullName} />
        <Row title="Tên đăng nhập" subtitle={user?.username} />
        <Row title="Vai trò" subtitle={user?.role === 'ADMIN' ? 'Quản trị viên' : 'Giáo viên'} />
      </RowGroup>

      <SectionHeader title="Đổi mật khẩu" />
      <View style={styles.card}>
        <TextField
          label="Mật khẩu hiện tại"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoComplete="current-password"
        />
        <TextField
          label="Mật khẩu mới (tối thiểu 6 ký tự)"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoComplete="new-password"
        />
        <TextField
          label="Nhập lại mật khẩu mới"
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          autoComplete="new-password"
          error={formError}
        />
        <Button
          title="Lưu mật khẩu mới"
          variant="secondary"
          onPress={() => void submitPassword()}
          loading={saving}
        />
      </View>

      <View style={styles.logout}>
        <Button title="Đăng xuất" variant="ghost" onPress={() => void doLogout()} />
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  flex: {
    flex: 1,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  logout: {
    marginTop: spacing.md,
  },
});
