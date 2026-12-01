import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AudioPlayer from '../../components/AudioPlayer';
import Emoji from '../../components/Emoji';
import ErrorView from '../../components/ErrorView';
import { AnswerButton, GameButton } from '../../components/game';
import LoadingView from '../../components/LoadingView';
import ShortAnswerBox from '../../components/ShortAnswerBox';
import { Float, PopIn } from '../../components/motion';
import type { UserStackParamList } from '../../navigation/types';
import { syncUserDataFromBackend } from '../../services/mock/data';
import { queryErrorMessage, useGetMistakesQuery, useReviewMistakeMutation } from '../../store/api';
import { gameFonts, spacing } from '../../theme';
import type { MistakeItem, MistakeReviewResult } from '../../types';
import { resolveMediaUri } from '../../utils/media';

type Props = NativeStackScreenProps<UserStackParamList, 'Mistakes'>;

const LETTERS = ['A', 'B', 'C', 'D'];
const BOX_HINT = [
  '',
  'mới sai',
  'ôn sau 1 ngày',
  'ôn sau 3 ngày',
  'ôn sau 7 ngày',
  'ôn sau 14 ngày',
];

function nextDueLabel(at: number | null): string {
  if (!at) return '';
  const mins = Math.round((at - Date.now()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} phút nữa`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} giờ nữa`;
  return `${Math.round(hours / 24)} ngày nữa`;
}

/**
 * Sổ tay lỗi sai: câu em làm sai được ôn lại theo hộp Leitner. Ôn đúng → lên hộp (gặp lại sau 1, 3, 7, 14 ngày),
 * đúng ở hộp 5 → thuộc rồi; ôn sai → về hộp 1.
 */
export default function MistakesScreen(_props: Props) {
  const insets = useSafeAreaInsets();
  const { data, error, isLoading, refetch } = useGetMistakesQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [review, reviewState] = useReviewMistakeMutation();
  // Phiên ôn: danh sách câu cố định lúc bắt đầu (không đổi khi dữ liệu tải lại)
  const [session, setSession] = useState<MistakeItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<MistakeReviewResult | null>(null);
  const [stats, setStats] = useState({ correct: 0, xp: 0 });

  if (isLoading) return <LoadingView message="Đang mở sổ tay lỗi sai…" />;
  if (!data) {
    return (
      <ErrorView message={queryErrorMessage(error) ?? 'Không tải được sổ tay.'} onRetry={refetch} />
    );
  }

  const start = () => {
    setSession(data.due);
    setIndex(0);
    setPicked(null);
    setResult(null);
    setStats({ correct: 0, xp: 0 });
  };

  const finish = () => {
    setSession(null);
    void refetch();
    void syncUserDataFromBackend(); // cập nhật XP / chuỗi ngày ở trang chủ
  };

  // ---------------- Đang ôn
  if (session && index < session.length) {
    const item = session[index];
    const q = item.question;
    const image = resolveMediaUri(q.imageUrl);
    const audio = resolveMediaUri(q.audioUrl);

    const isShort = q.answerType === 'SHORT';
    const choose = async (choiceId: number | null, answerText?: string) => {
      if (result || reviewState.isLoading) return;
      if (choiceId != null) setPicked(choiceId);
      const r = await review({ questionId: q.id, choiceId, answerText });
      if ('data' in r && r.data) {
        const res = r.data;
        setResult(res);
        setStats((s) => ({
          correct: s.correct + (res.correct ? 1 : 0),
          xp: s.xp + res.xpGained,
        }));
      } else {
        setPicked(null);
      }
    };

    const next = () => {
      setPicked(null);
      setTyped('');
      setResult(null);
      setIndex((i) => i + 1);
    };

    return (
      <ScrollView
        style={styles.page}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      >
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            Câu {index + 1}/{session.length}
          </Text>
          <View style={styles.boxPill}>
            <Ionicons name="file-tray-stacked" size={14} color="#7c3aed" />
            <Text style={styles.boxPillText}>Hộp {item.box}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.question}>{q.content}</Text>
          {image ? (
            <Image source={{ uri: image }} style={styles.image} resizeMode="contain" />
          ) : null}
          {audio ? <AudioPlayer uri={audio} label="Nghe" /> : null}
        </View>

        {isShort ? (
          <ShortAnswerBox
            value={typed}
            onChange={setTyped}
            onSubmit={() => void choose(null, typed)}
            loading={reviewState.isLoading}
            graded={!!result}
            acceptedAnswer={result?.acceptedAnswer ?? null}
          />
        ) : null}

        <View style={styles.choices}>
          {(isShort ? [] : q.choices).map((c, i) => {
            const isCorrect = result ? c.id === result.correctChoiceId : false;
            const isWrongPick = result ? c.id === picked && !result.correct : false;
            return (
              <AnswerButton
                key={c.id}
                kind={isCorrect ? 'true' : isWrongPick ? 'false' : 'choice'}
                letter={LETTERS[i]}
                label={c.content}
                selected={picked === c.id}
                dimmed={!!result && !isCorrect && !isWrongPick}
                disabled={!!result || reviewState.isLoading}
                onPress={() => void choose(c.id)}
              />
            );
          })}
        </View>

        {result ? (
          <PopIn>
            <View style={[styles.feedback, result.correct ? styles.good : styles.bad]}>
              <Text style={styles.feedbackTitle}>
                {result.mastered
                  ? 'Thuộc rồi! Câu này ra khỏi sổ 🎉'
                  : result.correct
                    ? `Đúng rồi! +${result.xpGained} XP · lên hộp ${result.box}`
                    : 'Chưa đúng — câu này về hộp 1, lát nữa ôn lại nhé'}
              </Text>
              {result.feedback ? (
                <Text style={styles.feedbackText}>🦉 {result.feedback}</Text>
              ) : null}
              {result.explanation ? (
                <Text style={styles.feedbackText}>{result.explanation}</Text>
              ) : null}
            </View>
            <GameButton
              label={index + 1 < session.length ? 'Câu tiếp theo' : 'Xem kết quả'}
              onPress={next}
              style={styles.fullButton}
            />
          </PopIn>
        ) : null}
      </ScrollView>
    );
  }

  // ---------------- Kết thúc phiên
  if (session) {
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.center}>
          <Float distance={6} duration={2200}>
            <Emoji name="owl" size={96} />
          </Float>
          <Text style={styles.bigTitle}>Ôn xong rồi!</Text>
          <Text style={styles.muted}>
            Đúng {stats.correct}/{session.length} câu · +{stats.xp} XP
          </Text>
        </View>
        <GameButton label="Về sổ tay" onPress={finish} style={styles.fullButton} />
      </ScrollView>
    );
  }

  // ---------------- Tổng quan sổ tay
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
    >
      <View style={styles.center}>
        <Float distance={5} duration={2400}>
          <Emoji name="memo" size={80} />
        </Float>
        <Text style={styles.bigTitle}>
          {data.dueCount > 0 ? `${data.dueCount} câu cần ôn hôm nay` : 'Không có câu nào cần ôn'}
        </Text>
        <Text style={styles.muted}>
          {data.dueCount > 0
            ? 'Ôn đúng nhiều lần liên tiếp thì câu sẽ ra khỏi sổ.'
            : data.nextDueAt
              ? `Lượt ôn tiếp theo: ${nextDueLabel(data.nextDueAt)}.`
              : 'Làm bài xong, câu nào sai sẽ tự vào sổ để em ôn lại.'}
        </Text>
      </View>

      {data.dueCount > 0 ? (
        <GameButton
          label={`Ôn ngay (${data.due.length} câu)`}
          pulse
          onPress={start}
          style={styles.fullButton}
        />
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Các hộp ôn tập</Text>
        {data.boxes.map((n, i) => (
          <View key={i} style={styles.boxRow}>
            <Text style={styles.boxName}>Hộp {i + 1}</Text>
            <Text style={styles.boxHint}>{BOX_HINT[i + 1]}</Text>
            <Text style={styles.boxCount}>{n} câu</Text>
          </View>
        ))}
        <View style={styles.boxRow}>
          <Text style={styles.boxName}>Thuộc rồi</Text>
          <Text style={styles.boxHint}>đã ra khỏi sổ</Text>
          <Text style={[styles.boxCount, { color: '#16a34a' }]}>{data.masteredCount} câu</Text>
        </View>
        {data.lockedCount > 0 ? (
          <Text style={styles.mutedSmall}>
            {data.lockedCount} câu sai thuộc đề thầy cô chưa cho xem lại — sẽ hiện khi được xem lại.
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f3ff' },
  content: {
    padding: spacing.md,
    gap: 14,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  center: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  bigTitle: {
    fontFamily: gameFonts.display,
    fontSize: 22,
    color: '#1e293b',
    textAlign: 'center',
  },
  muted: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
  },
  mutedSmall: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#64748b',
  },
  fullButton: { width: '100%' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: '#ddd6fe',
    padding: spacing.md,
    gap: 10,
    boxShadow: '0px 4px 0px 0px #a78bfa',
  },
  sectionTitle: {
    fontFamily: gameFonts.display,
    fontSize: 16,
    color: '#5b21b6',
  },
  boxRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  boxName: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 14,
    color: '#1e293b',
    width: 76,
  },
  boxHint: {
    flex: 1,
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#94a3b8',
  },
  boxCount: { fontFamily: gameFonts.bodyBold, fontSize: 14, color: '#7c3aed' },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressText: {
    fontFamily: gameFonts.display,
    fontSize: 16,
    color: '#5b21b6',
  },
  boxPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#ede9fe',
  },
  boxPillText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 13,
    color: '#7c3aed',
  },
  question: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 18,
    color: '#0f172a',
    lineHeight: 26,
  },
  image: { width: '100%', height: 180, borderRadius: 12 },
  choices: { gap: 10 },
  feedback: {
    borderRadius: 16,
    padding: 12,
    gap: 4,
    borderWidth: 2,
    marginBottom: 10,
  },
  good: { backgroundColor: '#f0fdf4', borderColor: '#86efac' },
  bad: { backgroundColor: '#fef2f2', borderColor: '#fca5a5' },
  feedbackTitle: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 15,
    color: '#0f172a',
  },
  feedbackText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 14,
    color: '#334155',
  },
});
