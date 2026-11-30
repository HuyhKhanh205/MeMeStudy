import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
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
  SearchBox,
  Segmented,
  teacherStyles,
} from '../../components/teacher/ui';
import type { TeacherStackParamList, TeacherTabParamList } from '../../navigation/types';
import { queryErrorMessage, useGetExamsQuery } from '../../store/api';
import type { ExamSummary } from '../../types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TeacherTabParamList, 'Exams'>,
  NativeStackScreenProps<TeacherStackParamList>
>;

type Filter = 'TEACHER' | 'ROUND';

const STATUS_TEXT = { HIDDEN: 'Đang ẩn', SCHEDULED: 'Chờ mở', OPEN: 'Đang mở', CLOSED: 'Đã đóng' } as const;

function examSubtitle(e: ExamSummary): string {
  const parts: string[] = [];
  // Bài của vòng luôn mở theo tiến độ → chỉ ghi trạng thái cho đề giáo viên giao
  if (e.source === 'TEACHER' && e.status) parts.push(STATUS_TEXT[e.status]);
  parts.push(e.roundTitle, `${e.questionCount} câu`, `${e.durationMinutes} phút`);
  if (e.deadline) parts.push(`hạn ${e.deadline}`);
  const n = e.submissionCount ?? 0;
  parts.push(n > 0 ? `${n} bài nộp` : 'chưa có bài nộp');
  return parts.join(' · ');
}

/** Danh sách đề: đề giáo viên giao (mặc định) hoặc bài của các vòng thi; chạm để xem chi tiết. */
export default function ExamListScreen({ navigation }: Props) {
  const { data, error, isLoading, isFetching, refetch } = useGetExamsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [filter, setFilter] = useState<Filter>('TEACHER');
  const [query, setQuery] = useState('');

  const exams = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? [])
      .filter((e) => e.source === filter)
      .filter(
        (e) => !q || e.title.toLowerCase().includes(q) || e.roundTitle.toLowerCase().includes(q),
      );
  }, [data, filter, query]);

  const teacherCount = (data ?? []).filter((e) => e.source === 'TEACHER').length;
  const roundCount = (data ?? []).filter((e) => e.source === 'ROUND').length;

  return (
    <Page onRefresh={refetch} refreshing={isFetching && !isLoading}>
      <Button title="Soạn đề mới" onPress={() => navigation.navigate('ExamImport')} />

      <View style={styles.toolbar}>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'TEACHER', label: `Đề giáo viên giao (${teacherCount})` },
            { value: 'ROUND', label: `Bài của vòng thi (${roundCount})` },
          ]}
        />
      </View>
      <SearchBox
        value={query}
        onChangeText={setQuery}
        placeholder="Tìm theo tên đề hoặc vòng thi"
      />

      {isLoading ? <LoadingBlock /> : null}
      {error ? (
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được danh sách đề.'}
          onRetry={refetch}
        />
      ) : null}

      {data && exams.length === 0 ? (
        query ? (
          <EmptyState
            icon="search-outline"
            title="Không có đề nào khớp"
            message={`Không tìm thấy “${query}”.`}
          />
        ) : filter === 'TEACHER' ? (
          <EmptyState
            icon="document-text-outline"
            title="Chưa có đề nào"
            message="Soạn đề mới (có thể kèm ảnh, audio) hoặc tải file PDF / Word để Gemini tách câu hỏi."
          />
        ) : (
          <EmptyState icon="document-text-outline" title="Chưa có bài của vòng thi" />
        )
      ) : null}

      {exams.length > 0 ? (
        <>
          <Text style={teacherStyles.muted}>
            Chạm vào đề để xem điểm từng học sinh và các câu hỏi.
          </Text>
          <RowGroup>
            {exams.map((e) => (
              <Row
                key={e.id}
                title={e.title}
                subtitle={examSubtitle(e)}
                trailing={<ScoreBadge score={e.averageScore ?? null} />}
                onPress={() => navigation.navigate('ExamDetail', { examId: e.id, title: e.title })}
                accessibilityLabel={`${e.title}. ${examSubtitle(e)}. Điểm trung bình ${e.averageScore ?? 'chưa có'}`}
              />
            ))}
          </RowGroup>
        </>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
  },
});
