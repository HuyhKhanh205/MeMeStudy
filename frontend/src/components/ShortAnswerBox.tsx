import { StyleSheet, Text, TextInput, View } from 'react-native';
import { gameFonts } from '../theme';
import { GameButton } from './game';

/**
 * Ô trả lời câu tự luận ngắn (luyện tập / sổ tay lỗi sai): gõ câu trả lời → "Kiểm tra" → máy chủ chấm theo nghĩa.
 * Sau khi chấm: khoá ô và hiện đáp án mẫu.
 */
export default function ShortAnswerBox({
  value,
  onChange,
  onSubmit,
  loading,
  acceptedAnswer,
  graded,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  loading?: boolean;
  /** Đáp án mẫu (có sau khi chấm) — mỗi dòng một cách đúng */
  acceptedAnswer?: string | null;
  /** Đã chấm xong (khoá ô nhập) */
  graded?: boolean;
}) {
  const accepted = (acceptedAnswer ?? '').split(/\r?\n/).filter((s) => s.trim());
  return (
    <View style={styles.box}>
      <TextInput
        style={[styles.input, graded && styles.inputLocked]}
        value={value}
        onChangeText={onChange}
        placeholder="Gõ câu trả lời của bạn…"
        placeholderTextColor="#94a3b8"
        multiline
        maxLength={500}
        editable={!graded && !loading}
        autoCorrect={false}
        accessibilityLabel="Câu trả lời"
      />
      {graded ? (
        accepted.length > 0 ? (
          <Text style={styles.accepted}>
            Đáp án mẫu: <Text style={styles.acceptedValue}>{accepted.join(' / ')}</Text>
          </Text>
        ) : null
      ) : (
        <>
          <Text style={styles.hint}>Đúng ý là được, không cần giống từng chữ.</Text>
          <GameButton
            label={loading ? 'Cú AI đang chấm…' : 'Kiểm tra'}
            onPress={onSubmit}
            loading={loading}
            disabled={loading || !value.trim()}
            style={styles.button}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  input: {
    minHeight: 90,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: '#c4b5fd',
    backgroundColor: '#ffffff',
    padding: 12,
    fontFamily: gameFonts.bodyBold,
    fontSize: 17,
    color: '#0f172a',
    textAlignVertical: 'top',
  },
  inputLocked: { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' },
  hint: { fontFamily: gameFonts.bodyBold, fontSize: 12, color: '#64748b' },
  accepted: { fontFamily: gameFonts.bodyBold, fontSize: 14, color: '#334155' },
  acceptedValue: { color: '#16a34a' },
  button: { width: '100%' },
});
