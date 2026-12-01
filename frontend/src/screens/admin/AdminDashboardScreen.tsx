import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';
import {
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  SectionHeader,
  StatGrid,
  StatTile,
  teacherStyles,
} from '../../components/teacher/ui';
import { useAuth } from '../../hooks/useAuth';
import type { AdminStackParamList, AdminTabParamList } from '../../navigation/types';
import { queryErrorMessage, useGetAdminStatsQuery } from '../../store/api';
import { colors, spacing } from '../../theme';

type Props = CompositeScreenProps<
  BottomTabScreenProps<AdminTabParamList, 'Overview'>,
  NativeStackScreenProps<AdminStackParamList>
>;

const AI_LABELS: Record<string, string> = {
  explain: 'Giải thích câu sai',
  import: 'Đọc file đề',
  generate: 'Soạn đề theo chủ đề',
  grade: 'Chấm tự luận',
  practice: 'Soạn câu luyện tập',
};

/** Cột ngang đơn giản (không cần thư viện biểu đồ). */
function Bars({ rows, max }: { rows: { label: string; value: number }[]; max: number }) {
  return (
    <View style={styles.bars}>
      {rows.map((r) => (
        <View
          key={r.label}
          style={styles.barRow}
          accessible
          accessibilityLabel={`${r.label}: ${r.value}`}
        >
          <Text style={styles.barLabel}>{r.label}</Text>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                { width: `${max > 0 && r.value > 0 ? Math.max(2, (r.value / max) * 100) : 0}%` },
              ]}
            />
          </View>
          <Text style={styles.barValue}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** Tổng quan toàn hệ thống cho quản trị viên. */
export default function AdminDashboardScreen({ navigation }: Props) {
  const { user } = useAuth();
  const { data, error, isLoading, isFetching, refetch } = useGetAdminStatsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });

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
          message={queryErrorMessage(error) ?? 'Không tải được thống kê.'}
          onRetry={refetch}
        />
      </Page>
    );
  }

  const days = data.submissionsPerDay.map((d) => ({
    label: d.day.slice(8, 10) + '/' + d.day.slice(5, 7),
    value: d.count,
  }));
  const maxDay = Math.max(0, ...days.map((d) => d.value));
  const ai = Object.entries(data.aiUsageTotals14d).map(([k, v]) => ({
    label: AI_LABELS[k] ?? k,
    value: v,
  }));
  const maxAi = Math.max(0, ...ai.map((a) => a.value));

  return (
    <Page onRefresh={refetch} refreshing={isFetching}>
      <View style={styles.head}>
        <Text style={teacherStyles.title}>Xin chào, {user?.fullName}</Text>
        <Text style={teacherStyles.muted}>Quản trị viên · toàn hệ thống</Text>
      </View>

      {data.pendingTeachers > 0 ? (
        <RowGroup>
          <Row
            title={`${data.pendingTeachers} giáo viên chờ duyệt`}
            subtitle="Chạm để xem và duyệt"
            onPress={() => navigation.navigate('Users', { status: 'PENDING' })}
          />
        </RowGroup>
      ) : null}

      <StatGrid>
        <StatTile
          label="Học sinh"
          value={data.usersByRole.USER}
          hint={`${data.activeStudents7d} hoạt động 7 ngày`}
        />
        <StatTile
          label="Giáo viên"
          value={data.usersByRole.TEACHER}
          hint={`${data.usersByRole.ADMIN} quản trị viên`}
        />
        <StatTile
          label="Bài đã nộp"
          value={data.submissionsTotal}
          hint={`${data.newUsers7d} tài khoản mới 7 ngày`}
        />
        <StatTile
          label="Đề thi"
          value={data.exams.round + data.exams.teacher}
          hint={`${data.exams.teacher} đề giáo viên · ${data.classes} lớp`}
        />
      </StatGrid>
      {data.lockedUsers > 0 ? (
        <Text style={teacherStyles.muted}>{data.lockedUsers} tài khoản đang bị khoá.</Text>
      ) : null}

      <SectionHeader title="Bài nộp 14 ngày qua" />
      <Bars rows={days} max={maxDay} />

      <SectionHeader title="Lượt dùng AI (Gemini) 14 ngày" />
      {ai.length === 0 ? (
        <Text style={teacherStyles.muted}>Chưa có lượt dùng AI nào.</Text>
      ) : (
        <Bars rows={ai} max={maxAi} />
      )}

      <SectionHeader title="Giáo viên có nhiều bài nộp" />
      {data.topTeachers.length === 0 ? (
        <Text style={teacherStyles.muted}>Chưa có bài nộp cho đề giáo viên.</Text>
      ) : (
        <RowGroup>
          {data.topTeachers.map((t) => (
            <Row key={t.name} title={t.name} subtitle={`${t.count} bài nộp`} />
          ))}
        </RowGroup>
      )}

      <SectionHeader title="Lớp có nhiều bài nộp" />
      {data.topClasses.length === 0 ? (
        <Text style={teacherStyles.muted}>Chưa có lớp nào có bài nộp.</Text>
      ) : (
        <RowGroup>
          {data.topClasses.map((c) => (
            <Row key={c.name} title={c.name} subtitle={`${c.count} bài nộp`} />
          ))}
        </RowGroup>
      )}

      <SectionHeader title="Quản lý khác" />
      <RowGroup>
        <Row
          title="Nhật ký thao tác"
          subtitle="Ai đã tạo / sửa / xoá gì"
          onPress={() => navigation.navigate('AuditLog')}
        />
        <Row
          title="Lớp học"
          subtitle="Mọi lớp của các giáo viên"
          onPress={() => navigation.navigate('ClassList')}
        />
        <Row title="Ngân hàng câu hỏi" onPress={() => navigation.navigate('QuestionList')} />
      </RowGroup>
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  bars: {
    gap: 6,
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  barLabel: { width: 120, fontSize: 12, color: colors.textMuted },
  barTrack: {
    flex: 1,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EEF2F7',
    overflow: 'hidden',
  },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.primary },
  barValue: { width: 32, textAlign: 'right', fontSize: 12, fontWeight: '600', color: colors.text },
});
