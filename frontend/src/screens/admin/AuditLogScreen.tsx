import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Page,
  Segmented,
  teacherStyles,
} from '../../components/teacher/ui';
import { queryErrorMessage, useGetAuditLogQuery } from '../../store/api';
import { colors, spacing } from '../../theme';
import type { AuditEntry } from '../../types';

type Filter = '' | 'user.' | 'exam.' | 'class.' | 'season.' | 'round.' | 'auth.';

const ACTION_LABEL: Record<string, string> = {
  'user.create': 'Tạo tài khoản',
  'user.approve': 'Duyệt giáo viên',
  'user.lock': 'Khoá tài khoản',
  'user.unlock': 'Mở khoá tài khoản',
  'user.role': 'Đổi vai trò',
  'user.reset-password': 'Đặt lại mật khẩu',
  'exam.create': 'Tạo đề',
  'exam.settings': 'Sửa cài đặt đề',
  'exam.questions': 'Sửa câu hỏi',
  'exam.classes': 'Giao đề cho lớp',
  'exam.delete': 'Xoá đề',
  'exam.duplicate': 'Nhân bản đề',
  'exam.reset-attempt': 'Cho học sinh làm lại',
  'exam.comment': 'Nhận xét bài làm',
  'class.create': 'Tạo lớp',
  'class.delete': 'Xoá lớp',
  'class.remove-member': 'Bỏ học sinh khỏi lớp',
  'class.bulk-students': 'Tạo tài khoản học sinh',
  'season.create': 'Tạo đợt thi',
  'season.update': 'Sửa đợt thi',
  'season.activate': 'Chọn đợt đang diễn ra',
  'round.update': 'Sửa vòng',
  'round.lock': 'Khoá vòng',
  'auth.failed-logins': 'Đăng nhập sai nhiều lần',
};

function when(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Entry({ e }: { e: AuditEntry }) {
  return (
    <View
      style={styles.entry}
      accessible
      accessibilityLabel={`${when(e.createdAt)}: ${e.actorName ?? 'Hệ thống'} ${ACTION_LABEL[e.action] ?? e.action}`}
    >
      <View style={styles.entryHead}>
        <Text style={styles.action}>{ACTION_LABEL[e.action] ?? e.action}</Text>
        <Text style={styles.time}>{when(e.createdAt)}</Text>
      </View>
      <Text style={styles.actor}>{e.actorName ?? 'Hệ thống'}</Text>
      {e.detail || e.targetId ? (
        <Text style={teacherStyles.muted}>
          {e.targetType && e.targetId ? `${e.targetType} #${e.targetId}` : ''}
          {e.detail ? `${e.targetId ? ' · ' : ''}${e.detail}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

/** Nhật ký thao tác: ai làm gì, lúc nào; lọc theo nhóm; tải thêm bản ghi cũ hơn. */
export default function AuditLogScreen() {
  const [filter, setFilter] = useState<Filter>('');
  const [limit, setLimit] = useState(50);
  const { data, error, isLoading, isFetching, refetch } = useGetAuditLogQuery(
    { action: filter || undefined, limit },
    { refetchOnMountOrArgChange: true },
  );

  return (
    <Page onRefresh={refetch} refreshing={isFetching && !isLoading}>
      <Segmented<Filter>
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setLimit(50);
        }}
        options={[
          { value: '', label: 'Tất cả' },
          { value: 'user.', label: 'Tài khoản' },
          { value: 'exam.', label: 'Đề thi' },
          { value: 'class.', label: 'Lớp' },
          { value: 'season.', label: 'Đợt thi' },
          { value: 'round.', label: 'Vòng' },
          { value: 'auth.', label: 'Đăng nhập' },
        ]}
      />
      {isLoading ? <LoadingBlock /> : null}
      {error ? (
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được nhật ký.'}
          onRetry={refetch}
        />
      ) : null}
      {data && data.length === 0 ? (
        <EmptyState icon="document-text-outline" title="Chưa có thao tác nào" />
      ) : null}
      {(data ?? []).map((e) => (
        <Entry key={e.id} e={e} />
      ))}
      {data && data.length >= limit && limit < 200 ? (
        <Button
          title="Xem thêm"
          variant="ghost"
          onPress={() => setLimit((l) => Math.min(200, l + 50))}
        />
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  entry: {
    gap: 2,
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  entryHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  action: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1 },
  time: { fontSize: 12, color: colors.textMuted },
  actor: { fontSize: 13, color: colors.text },
});
