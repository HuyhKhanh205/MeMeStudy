import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  ScoreBadge,
  SectionHeader,
  StatGrid,
  StatTile,
  formatDateTime,
  scoreTone,
  teacherStyles,
} from '../../components/teacher/ui';
import { useAuth } from '../../hooks/useAuth';
import type { TeacherStackParamList, TeacherTabParamList } from '../../navigation/types';
import { queryErrorMessage, useGetTeacherOverviewQuery } from '../../store/api';
import { spacing } from '../../theme';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TeacherTabParamList, 'Overview'>,
  NativeStackScreenProps<TeacherStackParamList>
>;

function todayLabel(): string {
  const d = new Date();
  const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  return `${days[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

/** Tổng quan cho giáo viên: vài con số chính + bài nộp gần đây + nút soạn đề. */
export default function DashboardScreen({ navigation }: Props) {
  const { user } = useAuth();
  const { data, error, isLoading, isFetching, refetch } = useGetTeacherOverviewQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });

  return (
    <Page onRefresh={refetch} refreshing={isFetching && !isLoading}>
      <View style={styles.hello}>
        <Text style={teacherStyles.title}>Xin chào, {user?.fullName}</Text>
        <Text style={teacherStyles.muted}>
          {user?.role === 'ADMIN' ? 'Quản trị viên' : 'Giáo viên'} · {todayLabel()}
        </Text>
      </View>

      <Button title="Soạn đề mới" onPress={() => navigation.navigate('ExamImport')} />

      {isLoading ? <LoadingBlock /> : null}
      {error ? (
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được số liệu.'}
          onRetry={refetch}
        />
      ) : null}

      {data ? (
        <>
          <StatGrid>
            <StatTile label="Học sinh" value={data.studentCount} />
            <StatTile
              label="Đề giáo viên giao"
              value={data.teacherExamCount}
              hint={`${data.examCount} đề tất cả`}
            />
            <StatTile label="Bài đã nộp" value={data.submissionCount} />
            <StatTile
              label="Điểm trung bình"
              value={data.averageScore ?? '–'}
              hint="thang 100"
              tone={scoreTone(data.averageScore)}
            />
          </StatGrid>

          <SectionHeader
            title="Bài nộp gần đây"
            action={{ label: 'Xem đề thi', onPress: () => navigation.navigate('Exams') }}
          />
          {data.recentSubmissions.length === 0 ? (
            <EmptyState
              icon="document-outline"
              title="Chưa có bài nộp nào"
              message="Khi học sinh nộp bài, kết quả sẽ hiện ở đây."
            />
          ) : (
            <RowGroup>
              {data.recentSubmissions.map((s) => (
                <Row
                  key={s.attemptId}
                  title={s.studentName}
                  subtitle={`${s.examTitle ?? ''}${s.className ? ` · ${s.className}` : ''} · ${formatDateTime(s.submittedAt)}`}
                  trailing={<ScoreBadge score={s.score} />}
                  onPress={
                    s.examId != null
                      ? () =>
                          navigation.navigate('ExamDetail', {
                            examId: s.examId!,
                            title: s.examTitle,
                          })
                      : undefined
                  }
                  accessibilityLabel={`${s.studentName}, ${s.examTitle}, ${s.score} điểm`}
                />
              ))}
            </RowGroup>
          )}
        </>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  hello: {
    gap: 2,
    marginBottom: spacing.xs,
  },
});
