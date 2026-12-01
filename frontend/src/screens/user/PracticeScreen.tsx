import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AudioPlayer from '../../components/AudioPlayer';
import Emoji from '../../components/Emoji';
import ErrorView from '../../components/ErrorView';
import { AnswerButton, GameButton } from '../../components/game';
import LoadingView from '../../components/LoadingView';
import { Float, PopIn } from '../../components/motion';
import ShortAnswerBox from '../../components/ShortAnswerBox';
import type { UserStackParamList } from '../../navigation/types';
import { syncUserDataFromBackend } from '../../services/mock/data';
import {
  queryErrorMessage,
  useAnswerPracticeMutation,
  useFinishPracticeMutation,
  useStartPracticeMutation,
} from '../../store/api';
import { gameFonts, spacing } from '../../theme';
import type { PracticeAnswerResult, PracticeSummary } from '../../types';
import { resolveMediaUri } from '../../utils/media';

type Props = NativeStackScreenProps<UserStackParamList, 'Practice'>;

const LETTERS = ['A', 'B', 'C', 'D'];

/**
 * Ôn tập nhanh / luyện theo chủ đề: 10 câu, chấm NGAY sau mỗi câu (đáp án + lời giải; câu tự luận có nhận xét
 * của AI). Câu sai tự vào sổ tay lỗi sai; xong phiên +2 XP mỗi câu đúng.
 */
export default function PracticeScreen({ route, navigation }: Props) {
  const { topic, sub } = route.params;
  const insets = useSafeAreaInsets();
  const [start, startState] = useStartPracticeMutation();
  const [answer, answerState] = useAnswerPracticeMutation();
  const [finish, finishState] = useFinishPracticeMutation();

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<PracticeAnswerResult | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [summary, setSummary] = useState<PracticeSummary | null>(null);

  // Mở màn là tạo phiên mới (máy chủ chọn câu ngẫu nhiên theo chủ đề)
  useEffect(() => {
    void start({ topic, sub, count: 10 });
  }, [start, topic, sub]);

  const restart = () => {
    setIndex(0);
    setPicked(null);
    setTyped('');
    setResult(null);
    setCorrectCount(0);
    setSummary(null);
    void start({ topic, sub, count: 10 });
  };

  if (startState.isLoading || startState.isUninitialized) {
    return (
      <LoadingView
        message={
          sub
            ? 'Cú MeMe đang chuẩn bị câu cho chủ đề này… (lần đầu có thể mất vài giây)'
            : 'Cú MeMe đang chọn câu cho bạn…'
        }
      />
    );
  }
  const session = startState.data;
  if (!session) {
    return (
      <ErrorView
        message={queryErrorMessage(startState.error) ?? 'Không bắt đầu được phiên luyện tập.'}
        onRetry={restart}
      />
    );
  }

  // ---------------- Chưa có câu cho chủ đề này
  if (!session.sessionId || session.questions.length === 0) {
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.center}>
          <Emoji name="redQuestionMark" size={80} />
          <Text style={styles.bigTitle}>Chưa có câu {session.title.toLowerCase()} để luyện</Text>
          <Text style={styles.muted}>
            Làm thêm bài của các vòng thi hoặc đề thầy cô giao, sau khi được xem lại thì câu sẽ có ở
            đây.
          </Text>
        </View>
        <GameButton label="Quay lại" onPress={navigation.goBack} style={styles.fullButton} />
      </ScrollView>
    );
  }

  const questions = session.questions;
  const sessionId = session.sessionId;

  const end = async () => {
    const r = await finish(sessionId);
    if ('data' in r && r.data) setSummary(r.data);
    void syncUserDataFromBackend(); // cập nhật XP / chuỗi ngày ở trang chủ
  };

  // ---------------- Tổng kết
  if (summary || finishState.isLoading) {
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.center}>
          <Float distance={6} duration={2200}>
            <Emoji name="trophy" size={96} />
          </Float>
          <Text style={styles.bigTitle}>Luyện xong {session.title.toLowerCase()}!</Text>
          {summary ? (
            <Text style={styles.muted}>
              Đúng {summary.correct}/{summary.answered} câu · +{summary.xpGained} XP
              {summary.answered > summary.correct
                ? '\nCâu sai đã được lưu vào Sổ tay lỗi sai.'
                : ''}
            </Text>
          ) : (
            <Text style={styles.muted}>Đang lưu kết quả…</Text>
          )}
        </View>
        <GameButton label="Luyện tiếp 10 câu" pulse onPress={restart} style={styles.fullButton} />
        <GameButton label="Về trang chủ" onPress={navigation.goBack} style={styles.fullButton} />
      </ScrollView>
    );
  }

  const q = questions[index];
  const isShort = q.answerType === 'SHORT';
  const image = resolveMediaUri(q.imageUrl);
  const audio = resolveMediaUri(q.audioUrl);
  const isLast = index + 1 >= questions.length;

  const grade = async (choiceId: number | null, answerText?: string) => {
    if (result || answerState.isLoading) return;
    if (choiceId != null) setPicked(choiceId);
    const r = await answer({ sessionId, questionId: q.id, choiceId, answerText });
    if ('data' in r && r.data) {
      const res = r.data;
      setResult(res);
      if (res.correct) setCorrectCount((c) => c + 1);
    } else {
      setPicked(null);
    }
  };

  const next = () => {
    if (isLast) {
      void end();
      return;
    }
    setPicked(null);
    setTyped('');
    setResult(null);
    setIndex((i) => i + 1);
  };

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.progressRow}>
        <Text style={styles.progressText}>
          Câu {index + 1}/{questions.length}
        </Text>
        <Text style={styles.scoreText}>Đúng {correctCount}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${(index / questions.length) * 100}%` }]} />
      </View>

      <View style={styles.card}>
        {isShort ? <Text style={styles.typeTag}>TỰ LUẬN NGẮN</Text> : null}
        <Text style={styles.question}>{q.content}</Text>
        {image ? <Image source={{ uri: image }} style={styles.image} resizeMode="contain" /> : null}
        {audio ? <AudioPlayer key={audio} uri={audio} label="Nghe" /> : null}
      </View>

      {isShort ? (
        <ShortAnswerBox
          value={typed}
          onChange={setTyped}
          onSubmit={() => void grade(null, typed)}
          loading={answerState.isLoading}
          graded={!!result}
          acceptedAnswer={result?.acceptedAnswer}
        />
      ) : (
        <View style={styles.choices}>
          {q.choices.map((c, i) => {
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
                disabled={!!result || answerState.isLoading}
                onPress={() => void grade(c.id)}
              />
            );
          })}
        </View>
      )}

      {answerState.error && !result ? (
        <Text style={styles.error}>{queryErrorMessage(answerState.error)}</Text>
      ) : null}

      {result ? (
        <PopIn>
          <View style={[styles.feedback, result.correct ? styles.good : styles.bad]}>
            <Text style={styles.feedbackTitle}>
              {result.correct ? 'Chính xác! 🎉' : 'Chưa đúng — câu này đã vào Sổ tay lỗi sai'}
            </Text>
            {result.feedback ? <Text style={styles.feedbackText}>🦉 {result.feedback}</Text> : null}
            {result.explanation ? (
              <Text style={styles.feedbackText}>💡 {result.explanation}</Text>
            ) : null}
          </View>
          <GameButton
            label={isLast ? 'Xem kết quả' : 'Câu tiếp theo'}
            pulse
            onPress={next}
            style={styles.fullButton}
          />
        </PopIn>
      ) : null}

      {!result ? (
        <Text style={styles.skip} onPress={() => void end()} accessibilityRole="button">
          Dừng và xem kết quả
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#eef2ff' },
  content: { padding: spacing.md, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
  center: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  bigTitle: { fontFamily: gameFonts.display, fontSize: 22, color: '#1e293b', textAlign: 'center' },
  muted: { fontFamily: gameFonts.bodyBold, fontSize: 14, color: '#64748b', textAlign: 'center' },
  fullButton: { width: '100%' },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressText: { fontFamily: gameFonts.display, fontSize: 16, color: '#3730a3' },
  scoreText: { fontFamily: gameFonts.bodyBold, fontSize: 14, color: '#16a34a' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#e0e7ff', overflow: 'hidden' },
  trackFill: { height: 8, backgroundColor: '#6366f1' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: '#c7d2fe',
    padding: spacing.md,
    gap: 10,
    boxShadow: '0px 4px 0px 0px #818cf8',
  },
  typeTag: { fontFamily: gameFonts.bodyBold, fontSize: 12, color: '#7c3aed' },
  question: { fontFamily: gameFonts.bodyBold, fontSize: 18, color: '#0f172a', lineHeight: 26 },
  image: { width: '100%', height: 180, borderRadius: 12 },
  choices: { gap: 10 },
  feedback: { borderRadius: 16, padding: 12, gap: 4, borderWidth: 2, marginBottom: 10 },
  good: { backgroundColor: '#f0fdf4', borderColor: '#86efac' },
  bad: { backgroundColor: '#fef2f2', borderColor: '#fca5a5' },
  feedbackTitle: { fontFamily: gameFonts.bodyBold, fontSize: 15, color: '#0f172a' },
  feedbackText: { fontFamily: gameFonts.bodyBold, fontSize: 14, color: '#334155' },
  error: { fontFamily: gameFonts.bodyBold, fontSize: 13, color: '#dc2626', textAlign: 'center' },
  skip: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 13,
    color: '#6366f1',
    textAlign: 'center',
    paddingVertical: 6,
  },
});
