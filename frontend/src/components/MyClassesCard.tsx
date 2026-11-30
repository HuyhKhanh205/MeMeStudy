import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { syncUserDataFromBackend } from '../services/mock/data';
import {
  queryErrorMessage,
  useGetMyClassesQuery,
  useJoinClassMutation,
  useLeaveClassMutation,
} from '../store/api';
import { gameFonts, spacing } from '../theme';
import { confirm, showAlert } from '../utils/confirm';
import Button from './Button';
import Card from './Card';

/** Học sinh: lớp của em + nhập mã lớp thầy cô gửi để vào lớp (thấy đề giao riêng cho lớp). */
export default function MyClassesCard() {
  const { data } = useGetMyClassesQuery();
  const [join, joinState] = useJoinClassMutation();
  const [leave] = useLeaveClassMutation();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onJoin = async () => {
    setError(null);
    const c = code.replace(/\s/g, '').toUpperCase();
    if (c.length !== 6) return setError('Mã lớp gồm 6 ký tự.');
    const r = await join(c);
    if ('error' in r && r.error) {
      setError(queryErrorMessage(r.error) ?? 'Không vào được lớp.');
      return;
    }
    setCode('');
    await syncUserDataFromBackend(); // tải lại đề: có thể có đề mới giao cho lớp
    if ('data' in r && r.data) {
      void showAlert(
        'Vào lớp thành công 🎉',
        `Em đã vào ${r.data.name} của ${r.data.teacherName}.`,
      );
    }
  };

  const onLeave = async (id: number, name: string) => {
    const ok = await confirm('Rời lớp?', `Em sẽ không thấy các đề giao riêng cho ${name} nữa.`, {
      confirmText: 'Rời lớp',
      destructive: true,
    });
    if (!ok) return;
    const r = await leave(id);
    if ('error' in r && r.error) {
      void showAlert('Không rời được lớp', queryErrorMessage(r.error) ?? 'Có lỗi xảy ra.');
      return;
    }
    await syncUserDataFromBackend();
  };

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="people" size={20} color="#0369a1" />
        <Text style={styles.title}>Lớp của em</Text>
      </View>
      {(data ?? []).map((c) => (
        <View key={c.id} style={styles.classRow}>
          <View style={styles.flex}>
            <Text style={styles.className}>{c.name}</Text>
            <Text style={styles.muted}>
              {c.teacherName} · {c.memberCount} bạn
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Rời ${c.name}`}
            onPress={() => void onLeave(c.id, c.name)}
            hitSlop={8}
          >
            <Text style={styles.leave}>Rời lớp</Text>
          </Pressable>
        </View>
      ))}
      {data && data.length === 0 ? (
        <Text style={styles.muted}>Em chưa vào lớp nào. Nhập mã lớp thầy cô gửi nhé!</Text>
      ) : null}
      <View style={styles.joinRow}>
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="Mã lớp (6 ký tự)"
          placeholderTextColor="#94a3b8"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
          accessibilityLabel="Mã lớp"
          onSubmitEditing={() => void onJoin()}
        />
        <View style={styles.joinBtn}>
          <Button title="Vào lớp" onPress={() => void onJoin()} loading={joinState.isLoading} />
        </View>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    borderWidth: 2.5,
    borderColor: '#bae6fd',
    padding: spacing.md,
    gap: 10,
    boxShadow: '0px 4px 0px 0px #38bdf8',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: gameFonts.display, fontSize: 17, color: '#0369a1' },
  classRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#f0f9ff',
  },
  flex: { flex: 1 },
  className: { fontFamily: gameFonts.bodyBold, fontSize: 15, color: '#0f172a' },
  muted: { fontFamily: gameFonts.bodyBold, fontSize: 13, color: '#64748b' },
  leave: { fontFamily: gameFonts.bodyBold, fontSize: 13, color: '#dc2626' },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    height: 46,
    borderWidth: 2,
    borderColor: '#bae6fd',
    borderRadius: 12,
    paddingHorizontal: 12,
    fontFamily: gameFonts.bodyBold,
    fontSize: 16,
    letterSpacing: 2,
    color: '#0f172a',
  },
  joinBtn: { minWidth: 110 },
  error: { fontFamily: gameFonts.bodyBold, fontSize: 13, color: '#dc2626' },
});
