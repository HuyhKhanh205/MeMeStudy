import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../../theme';
import type { QuestionStat, TeacherQuestion } from '../../types';
import { emojiNameOf, resolveMediaUri } from '../../utils/media';
import AudioPlayer from '../AudioPlayer';
import Emoji from '../Emoji';
import { Badge } from './ui';

const LETTERS = 'ABCDEFGH';

export function questionKind(q: TeacherQuestion): {
  label: string;
  icon: 'headset-outline' | 'image-outline' | 'text-outline';
} {
  if (q.type === 'LISTENING' || q.audioUrl) return { label: 'Nghe', icon: 'headset-outline' };
  if (q.type === 'IMAGE' || q.imageUrl) return { label: 'Hình', icon: 'image-outline' };
  return { label: 'Chữ', icon: 'text-outline' };
}

/**
 * Xem trước một câu hỏi cho giáo viên: nội dung, ảnh / audio, các lựa chọn (đáp án đúng tô xanh) và lời giải.
 * `collapsible`: mặc định chỉ hiện nội dung + đáp án đúng, chạm để mở đầy đủ (dùng ở danh sách dài).
 */
export default function QuestionPreview({
  question: q,
  index,
  meta,
  collapsible = false,
  stats,
}: {
  question: TeacherQuestion;
  index: number;
  meta?: string;
  collapsible?: boolean;
  /** Thống kê bài làm của học sinh (màn Chi tiết đề). */
  stats?: QuestionStat;
}) {
  const rate =
    stats && stats.answered > 0 ? Math.round((stats.correct * 100) / stats.answered) : null;
  const [open, setOpen] = useState(!collapsible);
  const kind = questionKind(q);
  const isShort = q.answerType === 'SHORT';
  const accepted = (q.answerText ?? '').split(/\r?\n/).filter((s) => s.trim());
  const correctIdx = q.choices.findIndex((c) => c.id === q.correctChoiceId);
  const correct = isShort
    ? accepted.join(' / ') || '—'
    : correctIdx >= 0
      ? `${LETTERS[correctIdx]}. ${q.choices[correctIdx].content}`
      : '—';
  const imageUri = resolveMediaUri(q.imageUrl);
  const imageEmoji = emojiNameOf(q.imageUrl);
  const audioUri = resolveMediaUri(q.audioUrl);

  const header = (
    <View style={styles.head}>
      <Text style={styles.number}>Câu {index + 1}</Text>
      <Badge
        label={kind.label}
        icon={kind.icon}
        tone={kind.label === 'Chữ' ? 'neutral' : 'primary'}
      />
      {isShort ? <Badge label="Tự luận" icon="create-outline" tone="warning" /> : null}
      {meta ? (
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
      ) : (
        <View style={styles.flex} />
      )}
      {collapsible ? (
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color="#94A3B8" />
      ) : null}
    </View>
  );

  const body = (
    <>
      {header}
      <Text style={styles.content} numberOfLines={open ? undefined : 2}>
        {q.content}
      </Text>
      {!open ? (
        <Text style={styles.correctLine} numberOfLines={1}>
          Đáp án: {correct}
        </Text>
      ) : null}
    </>
  );

  return (
    <View style={styles.card}>
      {collapsible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Câu ${index + 1}: ${q.content}. ${open ? 'Thu gọn' : 'Xem đầy đủ'}`}
          onPress={() => setOpen((v) => !v)}
          style={styles.gap}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.gap}>{body}</View>
      )}

      {open ? (
        <View style={styles.gap}>
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.image}
              contentFit="contain"
              accessibilityLabel={`Ảnh của câu ${index + 1}`}
            />
          ) : imageEmoji ? (
            <View style={styles.emojiBox}>
              <Emoji name={imageEmoji} size={56} />
              <Text style={styles.meta}>Hình minh hoạ mẫu</Text>
            </View>
          ) : null}
          {audioUri ? (
            <AudioPlayer key={audioUri} uri={audioUri} />
          ) : q.audioUrl ? (
            <Text style={styles.meta}>Audio mẫu (không có file): {q.audioUrl}</Text>
          ) : null}

          {stats ? (
            <Text
              style={[styles.statLine, rate != null && rate < 50 ? styles.statHard : null]}
              accessibilityLabel={`${stats.correct} trên ${stats.answered} học sinh làm đúng`}
            >
              {stats.answered === 0
                ? 'Chưa có học sinh trả lời'
                : `Đúng ${stats.correct}/${stats.answered} (${rate}%)${stats.blank ? ` · bỏ trống ${stats.blank}` : ''}${rate != null && rate < 50 ? ' · câu khó' : ''}`}
            </Text>
          ) : null}
          {isShort ? (
            <View style={[styles.choice, styles.choiceCorrect]}>
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              <Text style={[styles.choiceText, styles.choiceTextCorrect]}>
                Đáp án mẫu (AI chấm theo nghĩa): {accepted.join(' / ') || '—'}
              </Text>
            </View>
          ) : null}
          {(isShort ? [] : q.choices).map((c, i) => {
            const isCorrect = c.id === q.correctChoiceId;
            const picked = stats?.choiceCounts[String(c.id)] ?? 0;
            return (
              <View key={c.id} style={[styles.choice, isCorrect && styles.choiceCorrect]}>
                <Text style={[styles.letter, isCorrect && styles.letterCorrect]}>{LETTERS[i]}</Text>
                <Text style={[styles.choiceText, isCorrect && styles.choiceTextCorrect]}>
                  {c.content}
                </Text>
                {stats && stats.answered > 0 ? (
                  <Text style={styles.pickCount}>{picked} HS</Text>
                ) : null}
                {isCorrect ? (
                  <Ionicons
                    name="checkmark"
                    size={18}
                    color="#15803D"
                    accessibilityLabel="Đáp án đúng"
                  />
                ) : null}
              </View>
            );
          })}
          {q.explanation ? <Text style={styles.explanation}>Lời giải: {q.explanation}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  gap: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  flex: { flex: 1 },
  meta: { flex: 1, fontSize: 12, color: colors.textMuted, textAlign: 'right' },
  content: { fontSize: 15, color: colors.text, lineHeight: 22 },
  correctLine: { fontSize: 13, color: '#15803D', fontWeight: '600' },
  image: {
    width: '100%',
    height: 180,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  emojiBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceCorrect: { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' },
  letter: { width: 18, fontSize: 13, fontWeight: '700', color: colors.textMuted },
  letterCorrect: { color: '#15803D' },
  choiceText: { flex: 1, fontSize: 14, color: colors.text },
  choiceTextCorrect: { fontWeight: '600', color: '#166534' },
  explanation: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  statLine: { fontSize: 13, fontWeight: '600', color: '#15803D' },
  statHard: { color: '#B91C1C' },
  pickCount: { fontSize: 12, color: colors.textMuted, minWidth: 40, textAlign: 'right' },
});
