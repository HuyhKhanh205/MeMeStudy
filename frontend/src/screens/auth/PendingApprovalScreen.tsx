import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../components/Button';
import { useAuth } from '../../hooks/useAuth';
import { colors, radius, spacing } from '../../theme';
import { showAlert } from '../../utils/confirm';

/** Giáo viên vừa đăng ký: chờ quản trị viên duyệt mới dùng được chức năng giáo viên. */
export default function PendingApprovalScreen() {
  const { user, refreshUser, logout } = useAuth();
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      const me = await refreshUser();
      if (me?.status === 'PENDING') {
        void showAlert(
          'Chưa được duyệt',
          'Tài khoản vẫn đang chờ quản trị viên duyệt. Thử lại sau nhé.',
        );
      }
    } catch {
      void showAlert('Không kiểm tra được', 'Kiểm tra kết nối mạng rồi thử lại.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <View style={styles.icon}>
          <Ionicons name="hourglass-outline" size={36} color={colors.primary} />
        </View>
        <Text style={styles.title}>Đang chờ duyệt</Text>
        <Text style={styles.text}>
          Chào {user?.fullName}! Tài khoản giáo viên{' '}
          <Text style={styles.bold}>@{user?.username}</Text> cần quản trị viên duyệt trước khi soạn
          đề và quản lý lớp.
        </Text>
        <Text style={styles.muted}>
          Khi được duyệt, bấm “Kiểm tra lại” để vào giao diện giáo viên.
        </Text>
        <Button title="Kiểm tra lại" onPress={() => void check()} loading={checking} />
        <Button title="Đăng xuất" variant="ghost" onPress={() => void logout()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  icon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
  },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center' },
  text: { fontSize: 15, color: colors.text, lineHeight: 22, textAlign: 'center' },
  bold: { fontWeight: '700' },
  muted: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
});
