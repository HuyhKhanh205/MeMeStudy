import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import QuestionPreview, { questionKind } from '../../components/teacher/QuestionPreview';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  SearchBox,
  Segmented,
  teacherStyles,
} from '../../components/teacher/ui';
import { queryErrorMessage, useGetExamsQuery, useGetQuestionsQuery } from '../../store/api';
import { colors, spacing } from '../../theme';
import type { TeacherQuestion } from '../../types';

type KindFilter = 'ALL' | 'Chữ' | 'Hình' | 'Nghe';

/** Ngân hàng câu hỏi: tìm theo nội dung / đáp án, lọc theo dạng câu; chạm một câu để xem đầy đủ. */
export default function QuestionListScreen() {
  const questionsQuery = useGetQuestionsQuery(undefined, { refetchOnMountOrArgChange: true });
  const examsQuery = useGetExamsQuery();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('ALL');

  const examTitle = useMemo(() => {
    const map = new Map<number, string>();
    for (const e of examsQuery.data ?? []) map.set(e.id, e.title);
    return map;
  }, [examsQuery.data]);

  const all = useMemo(
    () => (questionsQuery.data ?? []) as TeacherQuestion[],
    [questionsQuery.data],
  );
  const counts = useMemo(() => {
    const c = { Chữ: 0, Hình: 0, Nghe: 0 } as Record<Exclude<KindFilter, 'ALL'>, number>;
    for (const q of all) c[questionKind(q).label as Exclude<KindFilter, 'ALL'>] += 1;
    return c;
  }, [all]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((item) => {
      if (kind !== 'ALL' && questionKind(item).label !== kind) return false;
      if (!q) return true;
      return (
        item.content.toLowerCase().includes(q) ||
        item.choices.some((c) => c.content.toLowerCase().includes(q)) ||
        (item.examId != null && (examTitle.get(item.examId) ?? '').toLowerCase().includes(q))
      );
    });
  }, [all, examTitle, kind, query]);

  const header = (
    <View style={styles.header}>
      <SearchBox
        value={query}
        onChangeText={setQuery}
        placeholder="Tìm nội dung, đáp án hoặc tên đề"
      />
      <Segmented<KindFilter>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'ALL', label: `Tất cả (${all.length})` },
          { value: 'Chữ', label: `Chữ (${counts.Chữ})` },
          { value: 'Hình', label: `Hình (${counts.Hình})` },
          { value: 'Nghe', label: `Nghe (${counts.Nghe})` },
        ]}
      />
      {questionsQuery.isLoading ? <LoadingBlock /> : null}
      {questionsQuery.error ? (
        <ErrorBlock
          message={queryErrorMessage(questionsQuery.error) ?? 'Không tải được câu hỏi.'}
          onRetry={questionsQuery.refetch}
        />
      ) : null}
      {questionsQuery.data ? (
        <Text style={teacherStyles.muted}>
          {filtered.length === all.length
            ? `${all.length} câu hỏi · chạm một câu để xem các lựa chọn, ảnh, audio`
            : `Tìm thấy ${filtered.length} / ${all.length} câu`}
        </Text>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={filtered}
      keyExtractor={(item) => String(item.id)}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      onRefresh={questionsQuery.refetch}
      refreshing={questionsQuery.isFetching && !questionsQuery.isLoading}
      ListEmptyComponent={
        questionsQuery.data ? (
          <EmptyState icon="search-outline" title="Không có câu hỏi nào khớp" />
        ) : null
      }
      renderItem={({ item, index }) => (
        <View style={styles.item}>
          <QuestionPreview
            question={item}
            index={index}
            meta={item.examId != null ? examTitle.get(item.examId) : undefined}
            collapsible
          />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
  },
  header: {
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  item: {
    width: '100%',
  },
});
