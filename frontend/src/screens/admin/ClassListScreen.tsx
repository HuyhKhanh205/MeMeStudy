import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../../components/Button';
import TextField from '../../components/TextField';
import { FormCard } from '../../components/teacher/form';
import {
  Badge,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Page,
  Row,
  RowGroup,
  SectionHeader,
  teacherStyles,
} from '../../components/teacher/ui';
import type { TeacherStackParamList, TeacherTabParamList } from '../../navigation/types';
import { queryErrorMessage, useCreateClassMutation, useGetClassesQuery } from '../../store/api';
import { spacing } from '../../theme';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TeacherTabParamList, 'Classes'>,
  NativeStackScreenProps<TeacherStackParamList>
>;

/** Danh sách lớp + tạo lớp mới. Mỗi lớp có mã tham gia để học sinh tự vào lớp. */
export default function ClassListScreen({ navigation }: Props) {
  const { data, error, isLoading, isFetching, refetch } = useGetClassesQuery();
  const [createClass, createState] = useCreateClassMutation();
  const [name, setName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async () => {
    setFormError(null);
    const n = name.trim();
    if (!n) return setFormError('Hãy nhập tên lớp, vd "Lớp 4A".');
    const result = await createClass(n);
    if ('error' in result && result.error) {
      setFormError(queryErrorMessage(result.error) ?? 'Không tạo được lớp.');
      return;
    }
    setName('');
    if ('data' in result && result.data) {
      navigation.navigate('ClassDetail', {
        classId: result.data.id,
        name: result.data.name,
      });
    }
  };

  return (
    <Page onRefresh={refetch} refreshing={isFetching && !isLoading}>
      <FormCard>
        <TextField
          label="Tạo lớp mới"
          value={name}
          onChangeText={setName}
          placeholder="Vd: Lớp 4A – năm học 2026"
          maxLength={80}
          onSubmitEditing={() => void submit()}
          returnKeyType="done"
        />
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Button title="Tạo lớp" onPress={() => void submit()} loading={createState.isLoading} />
      </FormCard>

      {isLoading ? <LoadingBlock /> : null}
      {error ? (
        <ErrorBlock
          message={queryErrorMessage(error) ?? 'Không tải được danh sách lớp.'}
          onRetry={refetch}
        />
      ) : null}

      {data && data.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="Chưa có lớp nào"
          message="Tạo lớp rồi gửi mã lớp cho học sinh, hoặc tạo sẵn tài khoản cho cả lớp."
        />
      ) : null}

      {data && data.length > 0 ? (
        <>
          <SectionHeader title={`Lớp của bạn (${data.length})`} />
          <RowGroup>
            {data.map((c) => (
              <Row
                key={c.id}
                title={c.name}
                subtitle={`${c.memberCount} học sinh · ${c.examCount} đề đã giao`}
                trailing={<Badge label={c.code} tone="primary" icon="key-outline" />}
                onPress={() =>
                  navigation.navigate('ClassDetail', {
                    classId: c.id,
                    name: c.name,
                  })
                }
                accessibilityLabel={`${c.name}, ${c.memberCount} học sinh, mã lớp ${c.code.split('').join(' ')}`}
              />
            ))}
          </RowGroup>
          <View style={styles.tip}>
            <Text style={teacherStyles.muted}>
              Giao đề cho lớp ở màn Cài đặt đề → “Giao cho lớp”. Đề chưa giao cho lớp nào thì mọi
              học sinh đều thấy.
            </Text>
          </View>
        </>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 14, color: '#DC2626' },
  tip: { paddingHorizontal: spacing.xs },
});
