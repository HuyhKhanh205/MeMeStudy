import Ionicons from '@expo/vector-icons/Ionicons';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ScreenCapture from 'expo-screen-capture';
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AnswerButton,
  CircleButton,
  GameBoard,
  GameButton,
  OceanBackground,
  SpeechBubble,
  StarIcon,
  StepProgress,
} from '../../components/game';
import Emoji from '../../components/Emoji';
import { Float, PopIn, Pulse } from '../../components/motion';
import { useAudioClip } from '../../hooks/useAudioClip';
import { useCountdown } from '../../hooks/useCountdown';
import { useResponsive } from '../../hooks/useResponsive';
import type { UserStackParamList } from '../../navigation/types';
import { mockApi } from '../../services/mock';
import {
  getRuntimeAttempts,
  syncUserDataFromBackend,
  mockExams,
  type Exam,
  type MockQuestionItem,
} from '../../services/mock/data';
import { gameColors, gameFonts, gameGradients, gameShadows, spacing } from '../../theme';
import { ApiError } from '../../types/api';
import { confirm, showAlert } from '../../utils/confirm';
import { emojiNameOf, resolveMediaUri } from '../../utils/media';

type Props = NativeStackScreenProps<UserStackParamList, 'Exam'>;

const LETTERS = 'ABCDEFGH';

/** Trộn ngẫu nhiên (Fisher–Yates) — dùng khi giáo viên bật xáo trộn câu hỏi / đáp án. */
function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Đáp án hiện tại theo dạng gửi máy chủ (câu chưa làm bỏ qua). */
function draftAnswers(
  questions: MockQuestionItem[],
  answers: Record<number, number>,
  textAnswers: Record<number, string>,
) {
  const out: { questionId: number; choiceId: number | null; answerText?: string | null }[] = [];
  for (const q of questions) {
    if (q.answerType === 'SHORT') {
      const t = (textAnswers[q.id] ?? '').trim();
      if (t) out.push({ questionId: q.id, choiceId: null, answerText: t });
    } else if (answers[q.id] != null) {
      out.push({ questionId: q.id, choiceId: answers[q.id] });
    }
  }
  return out;
}

export default function ExamScreen({ navigation, route }: Props) {
  const { roundId, roundTitle } = route.params;
  const insets = useSafeAreaInsets();
  const { isLandscape, isTablet } = useResponsive();

  // Nhận các tham số mở rộng (examId, mode)
  const routeParams = route.params as any;
  const targetExamId: number | undefined = routeParams?.examId;
  const mode: 'exam' | 'practice' = routeParams?.mode === 'practice' ? 'practice' : 'exam';

  // Tìm bài thi tương ứng (useMemo để `exam` giữ nguyên giữa các lần render)
  const exam: Exam = useMemo(() => {
    const roundExams = mockExams.filter((e) => e.roundId === roundId);
    return (
      (targetExamId ? roundExams.find((e) => e.id === targetExamId) : undefined) ??
      roundExams[0] ?? {
        id: 201,
        roundId: 2,
        order: 1,
        title: 'Bài 1: Hobbies & Sports',
        questionCount: 10,
        durationMinutes: 15,
        questionIds: [],
      }
    );
  }, [roundId, targetExamId]);

  // Lấy 10 câu hỏi của bài thi
  // Thứ tự câu / đáp án chốt một lần khi mở bài (xáo trộn nếu giáo viên bật trong cài đặt đề)
  const [questions] = useState<MockQuestionItem[]>(() => {
    const base = mockApi.getQuestionsForExam(exam.id);
    const ordered = exam.shuffleQuestions ? shuffled(base) : base;
    return exam.shuffleChoices
      ? ordered.map((q) => ({ ...q, choices: shuffled(q.choices) }))
      : ordered;
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  // Câu tự luận ngắn: chữ học sinh gõ (máy chủ chấm theo nghĩa khi nộp)
  const [textAnswers, setTextAnswers] = useState<Record<number, string>>({});
  const isAnswered = (q: MockQuestionItem) =>
    answers[q.id] != null || (textAnswers[q.id] ?? '').trim() !== '';
  const answeredCount = questions.filter(isAnswered).length;
  const [submitting, setSubmitting] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const expiresAt = new Date(startedAt + exam.durationMinutes * 60_000).toISOString();
  const submittedRef = useRef(false);
  // Chống gian lận: số lần rời ứng dụng (chuyển app / ẩn tab) trong lúc làm bài
  const leaveCountRef = useRef(0);
  const [leaveCount, setLeaveCount] = useState(0);
  // Bản "state" của submittedRef để bật/tắt chặn thoát (không đọc ref trong lúc render)
  const [submitted, setSubmitted] = useState(false);
  // Lượt thi đã tạo trên máy chủ: nộp lại sau lỗi mạng sẽ dùng lại, không tạo lượt mới
  const attemptIdRef = useRef<number | null>(null);
  // Giờ hết hạn do MÁY CHỦ chốt lúc bắt đầu lượt (vào lại lượt làm dở thì giữ nguyên giờ cũ, không tính lại từ đầu)
  const [serverDeadline, setServerDeadline] = useState<string | null>(null);
  // Chỉ lưu nháp sau khi đã nhận lượt từ máy chủ (và khôi phục đáp án cũ nếu là lượt làm dở) —
  // tránh ghi đè bản nháp trên máy chủ bằng bộ đáp án rỗng lúc mới mở màn
  const draftReadyRef = useRef(false);
  // Bản submitExam mới nhất (gán sau khi khai báo submitExam bên dưới)
  const submitExamRef = useRef<(() => Promise<void>) | null>(null);

  // Audio simulation state cho câu LISTENING
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioPlayCount, setAudioPlayCount] = useState(0);
  const audioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Đổi câu: dừng audio đang phát rồi chuyển câu (làm ngay trong sự kiện, không cần useEffect)
  const goToQuestion = useCallback((next: number | ((i: number) => number)) => {
    setIsPlayingAudio(false);
    if (audioTimerRef.current) clearTimeout(audioTimerRef.current);
    setCurrentIndex(next);
  }, []);

  // Chặn làm lại bài chính thức khi đã dùng hết số lần giáo viên cho phép (mặc định 1 lần)
  useEffect(() => {
    if (mode !== 'exam') return;
    const official = getRuntimeAttempts().filter(
      (a) => a.roundId === roundId && a.examId === exam.id && (a.mode ?? 'exam') !== 'practice',
    );
    const existingAttempt = official[0];
    if (existingAttempt && official.length >= (exam.maxAttempts ?? 1)) {
      submittedRef.current = true;
      void showAlert(
        'Bài thi đã hoàn thành',
        'Bạn đã hoàn thành bài kiểm tra này. Hệ thống sẽ mở lại kết quả của bạn.',
      );
      (navigation.replace as any)('Result', {
        result: {
          attemptId: existingAttempt.id,
          roundId: existingAttempt.roundId,
          roundTitle: existingAttempt.roundTitle,
          score: existingAttempt.score,
          correctCount: existingAttempt.correctCount,
          totalQuestions: existingAttempt.totalQuestions,
          submittedAt: existingAttempt.submittedAt,
          scoreHidden: existingAttempt.scoreHidden,
          reviewHidden: existingAttempt.reviewHidden,
          scoreAvailableAt: existingAttempt.scoreAvailableAt,
          reviewAvailableAt: existingAttempt.reviewAvailableAt,
          review: existingAttempt.review?.map((r) => ({
            questionId: r.questionId,
            correct: r.correct,
          })),
        },
        durationSeconds: existingAttempt.durationSeconds,
        fromHistory: true,
      });
    }
  }, [exam.id, exam.maxAttempts, mode, navigation, roundId]);

  // Tạo lượt thi NGAY KHI MỞ BÀI: bài không làm được (vòng chưa mở, đợt đã kết thúc...) thì báo luôn,
  // không để học sinh làm hết bài mới biết lúc nộp. Lỗi mạng thì bỏ qua — lúc nộp sẽ tạo lại.
  useEffect(() => {
    if (submittedRef.current) return;
    let cancelled = false;
    mockApi.startAttempt(roundId, exam.id, mode).then(
      (attempt) => {
        if (cancelled || attemptIdRef.current != null) return;
        attemptIdRef.current = attempt.id;
        if (attempt.expiresAt) setServerDeadline(attempt.expiresAt);
        if (attempt.resumed) {
          // Vào lại lượt làm dở: khôi phục đáp án đã chọn / đã gõ + số lần đã rời bài
          const choices: Record<number, number> = {};
          const texts: Record<number, string> = {};
          for (const a of attempt.draft ?? []) {
            if (a.choiceId != null) choices[a.questionId] = a.choiceId;
            if (a.answerText) texts[a.questionId] = a.answerText;
          }
          setAnswers(choices);
          setTextAnswers(texts);
          leaveCountRef.current = Math.max(leaveCountRef.current, attempt.leaveCount ?? 0);
          setLeaveCount(leaveCountRef.current);
          const left = Math.max(0, Math.round((new Date(attempt.expiresAt).getTime() - Date.now()) / 60_000));
          const done = Object.keys(choices).length + Object.keys(texts).length;
          const max = exam.maxLeaves ?? 0;
          if (mode === 'exam' && max > 0 && leaveCountRef.current > max) {
            draftReadyRef.current = true;
            void showAlert(
              'Bài đã được tự nộp',
              `Bạn đã rời bài làm ${leaveCountRef.current} lần (giáo viên cho phép tối đa ${max} lần).`,
            );
            void submitExamRef.current?.();
            return;
          }
          void showAlert(
            'Tiếp tục bài đang làm',
            `Bạn đã làm ${done} câu. Thời gian vẫn tính từ lúc bắt đầu — còn khoảng ${left} phút.`,
          );
        }
        draftReadyRef.current = true;
      },
      (e: unknown) => {
        if (cancelled || !(e instanceof ApiError) || (e.status !== 400 && e.status !== 404)) return;
        submittedRef.current = true;
        void showAlert('Chưa làm được bài này', e.message).then(() => navigation.goBack());
      },
    );
    return () => {
      cancelled = true;
    };
  }, [exam.id, exam.maxLeaves, mode, navigation, roundId]);

  // Lưu nháp đáp án lên máy chủ (chờ 0,7 giây sau lần chọn / gõ cuối) — thoát ra, tắt app, mất mạng giữa chừng
  // rồi vào lại trong giờ thì vẫn còn bài đang làm
  useEffect(() => {
    if (!draftReadyRef.current || submittedRef.current || attemptIdRef.current == null) return;
    const attemptId = attemptIdRef.current;
    const timer = setTimeout(() => {
      void mockApi
        .saveDraft(attemptId, draftAnswers(questions, answers, textAnswers), leaveCountRef.current)
        .catch(() => undefined);
    }, 700);
    return () => clearTimeout(timer);
  }, [answers, textAnswers, questions]);

  const toggleAudio = () => {
    if (audioUri) {
      // Audio thật (giáo viên tải lên): expo-audio phát / dừng; đếm số lần nghe khi bắt đầu phát
      void audioClip.toggle().then((started) => {
        if (started) setAudioPlayCount((c) => c + 1);
      });
      return;
    }
    // Dữ liệu mẫu cũ chỉ có tên file .mp3 không tồn tại → giả lập đang phát 6 giây
    if (isPlayingAudio) {
      setIsPlayingAudio(false);
      if (audioTimerRef.current) clearTimeout(audioTimerRef.current);
    } else {
      setIsPlayingAudio(true);
      setAudioPlayCount((c) => c + 1);
      // Giả lập đoạn audio kết thúc sau 6 giây
      audioTimerRef.current = setTimeout(() => {
        setIsPlayingAudio(false);
      }, 6000);
    }
  };

  // Ngăn vô tình thoát khi đang thi
  usePreventRemove(!submitted, ({ data }) => {
    if (submittedRef.current) {
      navigation.dispatch(data.action);
      return;
    }
    const deadline = serverDeadline ?? expiresAt;
    const hhmm = new Date(deadline).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const message =
      attemptIdRef.current == null
        ? 'Bài làm chưa được lưu trên máy chủ (mất mạng) — thoát bây giờ sẽ mất các câu đã chọn.'
        : `Các câu đã chọn được lưu lại. Vào lại bài trước ${hhmm} để làm tiếp — thời gian vẫn tiếp tục tính. ` +
          'Hết giờ mà chưa quay lại, bài sẽ tự nộp với các câu đã chọn.' +
          (mode === 'exam' && (exam.maxLeaves ?? 0) > 0 ? ' Thoát ra được tính là một lần rời bài.' : '');
    void confirm('Thoát bài thi?', message, {
      confirmText: 'Thoát',
      destructive: true,
    }).then(async (ok) => {
      if (!ok) return;
      const attemptId = attemptIdRef.current;
      if (attemptId != null && draftReadyRef.current) {
        if (mode === 'exam') {
          leaveCountRef.current += 1;
          setLeaveCount(leaveCountRef.current);
        }
        // Lưu ngay (không chờ hẹn giờ); lỗi mạng thì vẫn cho thoát — bản lưu gần nhất trên máy chủ còn nguyên
        await mockApi
          .saveDraft(attemptId, draftAnswers(questions, answers, textAnswers), leaveCountRef.current)
          .catch(() => undefined);
      }
      navigation.dispatch(data.action);
    });
  });

  // Nộp bài
  const submitExam = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitted(true);
    setSubmitting(true);

    try {
      const durationSeconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      // Tạo lượt thi (chỉ lần đầu) rồi nộp. Ở chế độ backend thật, lỗi mạng sẽ ném ra
      // và không có điểm "giả" nào được hiện ra khi bài chưa lưu vào database.
      const body = {
        answers: questions.map((q) =>
          q.answerType === 'SHORT'
            ? { questionId: q.id, choiceId: null, answerText: (textAnswers[q.id] ?? '').trim() }
            : { questionId: q.id, choiceId: answers[q.id] ?? null },
        ),
      };
      const newAttempt = async () => {
        const attempt = await mockApi.startAttempt(roundId, exam.id, mode);
        attemptIdRef.current = attempt.id;
        return attempt.id;
      };
      const attemptId = attemptIdRef.current ?? (await newAttempt());
      let result;
      try {
        result = await mockApi.submitAttempt(attemptId, body, {
          durationSeconds,
          mode,
          leaveCount: leaveCountRef.current,
        });
      } catch (err) {
        // 404 = máy chủ không còn lượt thi này (vd. backend vừa khởi động lại) → tạo lượt mới, nộp lại 1 lần
        if (!(err instanceof ApiError) || err.status !== 404) throw err;
        result = await mockApi.submitAttempt(await newAttempt(), body, {
          durationSeconds,
          mode,
          leaveCount: leaveCountRef.current,
        });
      }

      // Thêm thông tin bài thi vào kết quả để màn Result sử dụng
      (result as any).examId = exam.id;
      (result as any).examOrder = exam.order;
      (result as any).mode = mode;

      navigation.replace('Result', { result, durationSeconds });
    } catch (e: any) {
      setSubmitting(false);
      if (e instanceof ApiError && e.status === 409) {
        // Lần nộp trước thực ra đã tới máy chủ (chỉ mất phản hồi) → bài đã được lưu
        await syncUserDataFromBackend();
        await showAlert(
          'Bài đã được nộp',
          'Máy chủ đã nhận bài làm của bạn. Xem điểm trong mục Lịch sử nhé.',
        );
        navigation.goBack();
        return;
      }
      submittedRef.current = false;
      setSubmitted(false);
      void showAlert(
        'Chưa nộp được bài',
        `${e?.message || 'Có lỗi xảy ra khi nộp bài.'}
Đáp án của bạn vẫn được giữ nguyên — kiểm tra kết nối mạng rồi bấm "Nộp bài" lần nữa.`,
      );
    }
  }, [answers, textAnswers, exam, mode, navigation, questions, roundId, startedAt]);

  // Listener AppState / lượt làm dở cần bản submitExam mới nhất mà không đăng ký lại
  useEffect(() => {
    submitExamRef.current = submitExam;
  }, [submitExam]);

  const handleAutoSubmit = async () => {
    void showAlert('Hết giờ làm bài!', 'Thời gian đã hết, hệ thống sẽ tự động nộp bài.');
    await submitExam();
  };

  // Chặn chụp / quay màn hình khi giáo viên bật (chỉ Android, iOS)
  useEffect(() => {
    if (!exam.preventScreenshot || mode !== 'exam' || Platform.OS === 'web') return;
    void ScreenCapture.preventScreenCaptureAsync('exam').catch(() => undefined);
    return () => {
      void ScreenCapture.allowScreenCaptureAsync('exam').catch(() => undefined);
    };
  }, [exam.preventScreenshot, mode]);

  // Đếm số lần rời ứng dụng; quá giới hạn của giáo viên thì tự nộp bài
  useEffect(() => {
    if (mode !== 'exam') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'background' || submittedRef.current) return;
      leaveCountRef.current += 1;
      setLeaveCount(leaveCountRef.current);
      const max = exam.maxLeaves ?? 0;
      if (max > 0 && leaveCountRef.current > max) {
        void showAlert(
          'Bài đã được tự nộp',
          `Bạn đã rời bài làm ${leaveCountRef.current} lần (giáo viên cho phép tối đa ${max} lần).`,
        );
        void submitExamRef.current?.();
      }
    });
    return () => sub.remove();
  }, [exam.maxLeaves, mode]);

  // Hạn giờ đếm ngược (đặt sau handleAutoSubmit để không dùng biến trước khi khai báo)
  const { label: timeLeft, secondsLeft } = useCountdown(serverDeadline ?? expiresAt, () => {
    void handleAutoSubmit();
  });

  const handleSubmitPress = async () => {
    const unanswered = questions.length - answeredCount;
    const message =
      unanswered > 0
        ? `Bạn còn ${unanswered} câu chưa trả lời. Vẫn nộp bài?`
        : 'Bạn chắc chắn muốn nộp bài?';
    if (await confirm('Nộp bài', message, { confirmText: 'Nộp bài' })) {
      await submitExam();
    }
  };

  const question = questions[currentIndex];
  const imageUri = resolveMediaUri(question.imageUrl);
  const imageEmoji = emojiNameOf(question.imageUrl);
  const audioUri = resolveMediaUri(question.audioUrl);
  const audioClip = useAudioClip(audioUri);
  const audioPlaying = audioUri ? audioClip.playing : isPlayingAudio;
  const total = questions.length;
  const isLast = currentIndex === total - 1;
  const isShort = question.answerType === 'SHORT';
  const currentAnswered = isAnswered(question);
  const selectedChoiceId = answers[question.id];

  // Mascot bubble text gợi ý
  const bubbleText =
    secondsLeft > 0 && secondsLeft <= 60
      ? 'Sắp hết giờ rồi, cố gắng nộp bài nhé!'
      : isLast
        ? 'Câu cuối rồi! Kiểm tra lại rồi bấm Nộp bài nhé.'
        : currentAnswered
          ? 'Tuyệt vời! Bấm Câu tiếp theo để làm tiếp nhé.'
          : 'Đọc kỹ câu hỏi nhé, Cú MeMe tin bạn làm được!';

  const handleSelectChoice = (choiceId: number) => {
    setAnswers((prev) => ({ ...prev, [question.id]: choiceId }));
  };

  // Bảng câu hỏi (đề, các đáp án) dùng chung cho cả dọc và ngang
  const questionBoardNode = (
    <Animated.View key={currentIndex} entering={FadeInRight.duration(260)}>
      <GameBoard style={styles.board}>
        {/* Tiêu đề & Nội dung câu */}
        <View style={styles.questionHeader}>
          <LinearGradient colors={gameGradients.blueCircle} style={styles.questionBadge}>
            <Text style={styles.questionBadgeText}>{currentIndex + 1}</Text>
          </LinearGradient>
          <View style={styles.typePill}>
            <Text style={styles.typePillText}>
              {isShort
                ? 'TỰ LUẬN NGẮN'
                : question.type === 'LISTENING'
                  ? 'NGHE'
                  : question.type === 'IMAGE'
                    ? 'HÌNH ẢNH'
                    : 'TRẮC NGHIỆM'}
            </Text>
          </View>
        </View>

        <Text style={styles.questionContent}>{question.content}</Text>

        {/* Ảnh / audio của câu (có thể có cả hai): file giáo viên tải lên, hoặc emoji / audio giả lập của dữ liệu mẫu */}
        {(question.type === 'LISTENING' || question.audioUrl) && (
          <View style={styles.listeningCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={audioPlaying ? 'Dừng audio' : 'Nghe audio'}
              onPress={toggleAudio}
              style={[styles.audioBtn, audioPlaying && styles.audioBtnPlaying]}
            >
              <Ionicons
                name={audioPlaying ? 'pause-circle' : 'volume-high'}
                size={28}
                color="#ffffff"
              />
              <Text style={styles.audioBtnText}>
                {audioPlaying ? 'Đang phát âm thanh...' : 'Bấm để nghe audio'}
              </Text>
            </Pressable>
            {audioUri ? (
              <View style={styles.audioTrack}>
                <View
                  style={[
                    styles.audioTrackFill,
                    { width: `${Math.round(audioClip.progress * 100)}%` },
                  ]}
                />
              </View>
            ) : null}
            <Text style={styles.audioMeta}>
              {audioUri && audioPlaying
                ? audioClip.timeLabel
                : audioPlayCount > 0
                  ? `Đã nghe: ${audioPlayCount} lần (Cho phép nghe lại)`
                  : 'Bấm nút trên để nghe giọng đọc bản xứ'}
            </Text>
          </View>
        )}

        {(imageUri || imageEmoji) && (
          <View style={styles.imageCard}>
            {imageUri ? (
              <Image
                source={{ uri: imageUri }}
                style={styles.questionImage}
                contentFit="contain"
                transition={150}
                accessibilityLabel="Hình minh hoạ của câu hỏi"
              />
            ) : imageEmoji ? (
              <View style={styles.imageIllustrationBox}>
                <Emoji name={imageEmoji} size={80} />
              </View>
            ) : null}
            <Text style={styles.imageHint}>Quan sát hình ảnh và chọn đáp án đúng nhất</Text>
          </View>
        )}

        {/* Câu tự luận ngắn: gõ câu trả lời (không cần đúng từng chữ, máy chấm theo nghĩa) */}
        {isShort ? (
          <View style={styles.shortBox}>
            <TextInput
              style={styles.shortInput}
              value={textAnswers[question.id] ?? ''}
              onChangeText={(t) => setTextAnswers((prev) => ({ ...prev, [question.id]: t }))}
              placeholder="Gõ câu trả lời của bạn…"
              placeholderTextColor="#94a3b8"
              multiline
              maxLength={500}
              editable={!submitting}
              autoCorrect={false}
              accessibilityLabel={`Câu trả lời cho câu ${currentIndex + 1}`}
            />
            <Text style={styles.shortHint}>
              Viết ngắn gọn. Đúng ý là được tính điểm, không cần giống từng chữ.
            </Text>
          </View>
        ) : null}

        {/* Danh sách các đáp án A, B, C, D */}
        <View style={styles.answersList} accessibilityRole="radiogroup">
          {question.choices.map((choice, i) => {
            const isSelected = selectedChoiceId === choice.id;
            const isDimmed = selectedChoiceId != null && !isSelected;

            return (
              <AnswerButton
                key={choice.id}
                kind="choice"
                letter={LETTERS[i]}
                label={choice.content}
                selected={isSelected}
                dimmed={isDimmed}
                disabled={submitting}
                onPress={() => handleSelectChoice(choice.id)}
                style={styles.answerItem}
              />
            );
          })}
        </View>

        {/* Chế độ ÔN TẬP: Hiện ngay giải thích đúng/sai sau khi chọn */}
        {mode === 'practice' && !isShort && currentAnswered && question.correctChoiceId >= 0 && (
          <View
            style={[
              styles.explanationBox,
              selectedChoiceId === question.correctChoiceId
                ? styles.explainCorrect
                : styles.explainWrong,
            ]}
          >
            <View style={styles.explainHeader}>
              <Ionicons
                name={
                  selectedChoiceId === question.correctChoiceId
                    ? 'checkmark-circle'
                    : 'alert-circle'
                }
                size={18}
                color={selectedChoiceId === question.correctChoiceId ? '#16a34a' : '#dc2626'}
              />
              <Text
                style={[
                  styles.explainTitle,
                  {
                    color: selectedChoiceId === question.correctChoiceId ? '#16a34a' : '#dc2626',
                  },
                ]}
              >
                {selectedChoiceId === question.correctChoiceId
                  ? 'Chính xác! (+10 điểm)'
                  : 'Chưa đúng rồi!'}
              </Text>
            </View>
            <Text style={styles.explainText}>{question.explanation}</Text>
          </View>
        )}
      </GameBoard>
    </Animated.View>
  );

  // Điều hướng Trước / Sau & Nộp bài
  const navBarNode = (
    <View style={styles.navBarRow}>
      <Pressable
        disabled={currentIndex === 0}
        onPress={() => goToQuestion((i) => Math.max(0, i - 1))}
        style={[styles.navBtn, currentIndex === 0 && styles.navBtnDisabled]}
      >
        <Ionicons name="arrow-back" size={16} color="#ffffff" />
        <Text style={styles.navBtnText}>Câu trước</Text>
      </Pressable>

      {!isLast ? (
        <Pressable
          onPress={() => goToQuestion((i) => Math.min(total - 1, i + 1))}
          style={[styles.navBtn, styles.navBtnNext]}
        >
          <Text style={styles.navBtnText}>Câu sau</Text>
          <Ionicons name="arrow-forward" size={16} color="#ffffff" />
        </Pressable>
      ) : (
        <Pressable onPress={handleSubmitPress} style={[styles.navBtn, styles.navBtnSubmit]}>
          <Ionicons name="checkmark-done" size={16} color="#ffffff" />
          <Text style={styles.navBtnText}>Nộp bài</Text>
        </Pressable>
      )}
    </View>
  );

  // Mascot Bạch tuộc + Bong bóng động viên + Nút Trả lời / Tiếp tục / Nộp bài
  const mascotActionNode = (
    <View style={[styles.footerSection, isLandscape && styles.footerSectionLandscape]}>
      <Float style={styles.mascotBox} distance={8}>
        <Emoji name="octopus" size={isLandscape ? 104 : 96} />
      </Float>

      <PopIn key={bubbleText} style={styles.bubbleBox}>
        <SpeechBubble text={bubbleText} />
      </PopIn>

      <GameButton
        label={isLast ? 'Nộp bài ngay' : currentAnswered ? 'Tiếp tục' : 'Trả lời'}
        onPress={() => {
          if (isLast) void handleSubmitPress();
          else goToQuestion((i) => Math.min(total - 1, i + 1));
        }}
        disabled={submitting}
        loading={submitting}
        pulse={!submitting && (isLast || currentAnswered)}
        style={styles.mainActionButton}
      />
    </View>
  );

  return (
    <OceanBackground>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 6 }]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.page,
            isTablet && !isLandscape && styles.pageTabletPortrait,
            isLandscape && styles.pageLandscape,
          ]}
        >
          {/* Header trên: Nút quay lại + Tiêu đề vòng/bài + Thanh bước câu */}
          <View style={styles.headerRow}>
            <CircleButton
              icon="arrow-back"
              accessibilityLabel="Quay lại"
              onPress={navigation.goBack}
            />

            <View style={styles.headerTitleWrap}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {roundTitle} · {exam.order > 0 ? `Bài ${exam.order}` : exam.title}
              </Text>
              {mode === 'practice' && (
                <View style={styles.practiceBadge}>
                  <Text style={styles.practiceBadgeText}>ÔN TẬP</Text>
                </View>
              )}
            </View>

            <StepProgress
              total={total}
              current={currentIndex}
              isAnswered={(i) => isAnswered(questions[i])}
              onSelect={goToQuestion}
            />
          </View>

          {/* Info bar: Đồng hồ đếm ngược · Tiến độ làm bài · Câu x/10 */}
          <LinearGradient colors={gameGradients.infoBar} style={styles.infoBar}>
            <Pulse active={secondsLeft > 0 && secondsLeft <= 60} scale={1.1}>
              <LinearGradient
                colors={secondsLeft <= 60 ? gameGradients.redAnswer : gameGradients.timerPill}
                style={styles.timer}
              >
                <Ionicons name="time-outline" size={17} color="#ffffff" />
                <Text style={styles.timerText}>{timeLeft}</Text>
              </LinearGradient>
            </Pulse>

            <View style={styles.infoItem}>
              <StarIcon size={18} />
              <Text style={styles.infoText}>
                Đã làm: {answeredCount}/{total}
              </Text>
            </View>

            {leaveCount > 0 ? (
              <Text
                style={[styles.infoMuted, styles.leaveWarn]}
                accessibilityLabel={`Đã rời bài làm ${leaveCount} lần`}
              >
                Rời bài {leaveCount}
                {exam.maxLeaves ? `/${exam.maxLeaves}` : ''} lần
              </Text>
            ) : (
              <Text style={styles.infoMuted}>
                Câu {currentIndex + 1}/{total}
              </Text>
            )}
          </LinearGradient>

          {isLandscape ? (
            /* Chế độ xoay ngang: bố cục 2 cột (Trái: bảng câu hỏi + điều hướng; Phải: bạch tuộc + bong bóng + nút) */
            <View style={styles.landscapeColumns}>
              <View style={styles.landscapeLeftCol}>
                {questionBoardNode}
                {navBarNode}
              </View>
              <View style={styles.landscapeRightCol}>{mascotActionNode}</View>
            </View>
          ) : (
            /* Chế độ dọc: giữ nguyên bố cục 1 cột như hiện tại */
            <>
              {questionBoardNode}
              {navBarNode}
              {mascotActionNode}
            </>
          )}
        </View>
      </ScrollView>
    </OceanBackground>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    paddingBottom: 40,
  },
  page: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  pageTabletPortrait: {
    maxWidth: 640,
  },
  pageLandscape: {
    maxWidth: 1080,
  },
  landscapeColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 18,
  },
  landscapeLeftCol: {
    flex: 1.4,
    gap: 12,
  },
  landscapeRightCol: {
    flex: 0.9,
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 14,
    color: '#ffffff',
  },
  practiceBadge: {
    backgroundColor: '#ffc93c',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
    alignSelf: 'flex-start',
  },
  practiceBadgeText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 9,
    color: '#7a4a22',
  },
  infoBar: {
    height: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: gameColors.boardBorder,
    boxShadow: gameShadows.infoBar,
  },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  timerText: {
    fontFamily: gameFonts.display,
    fontSize: 17,
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  infoText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 14,
    color: gameColors.ink,
  },
  infoMuted: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 14,
    color: gameColors.inkMuted,
  },
  board: {
    padding: spacing.md,
    gap: 12,
  },
  questionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  questionBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  questionBadgeText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 15,
    color: '#ffffff',
  },
  typePill: {
    backgroundColor: '#dbeafe',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  typePillText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 10,
    color: '#1d4ed8',
  },
  questionContent: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 16,
    lineHeight: 22,
    color: '#1e293b',
  },
  listeningCard: {
    backgroundColor: '#eff6ff',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#bfdbfe',
    padding: 12,
    alignItems: 'center',
    gap: 8,
  },
  audioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2563eb',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    boxShadow: '0px 3px 0px 0px #1e40af',
  },
  audioBtnPlaying: {
    backgroundColor: '#ea580c',
    boxShadow: '0px 3px 0px 0px #c2410c',
  },
  audioBtnText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
    color: '#ffffff',
  },
  audioMeta: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
  },
  imageCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#e2e8f0',
    padding: 12,
    alignItems: 'center',
    gap: 6,
  },
  leaveWarn: {
    color: '#b91c1c',
  },
  questionImage: {
    width: '100%',
    height: 200,
    borderRadius: 12,
  },
  audioTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: '#bfdbfe',
    overflow: 'hidden',
  },
  audioTrackFill: {
    height: 6,
    backgroundColor: '#2563eb',
  },
  imageIllustrationBox: {
    width: 100,
    height: 90,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageHint: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
  },
  shortBox: {
    gap: 6,
    marginTop: 4,
  },
  shortInput: {
    minHeight: 96,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: '#93c5fd',
    backgroundColor: '#ffffff',
    padding: 12,
    fontFamily: gameFonts.bodyBold,
    fontSize: 17,
    color: '#0f172a',
    textAlignVertical: 'top',
  },
  shortHint: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#475569',
  },
  answersList: {
    gap: 10,
    marginTop: 4,
  },
  answerItem: {
    width: '100%',
  },
  explanationBox: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 10,
    gap: 4,
    marginTop: 4,
  },
  explainCorrect: {
    backgroundColor: '#f0fdf4',
    borderColor: '#86efac',
  },
  explainWrong: {
    backgroundColor: '#fef2f2',
    borderColor: '#fca5a5',
  },
  explainHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  explainTitle: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
  },
  explainText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#334155',
    lineHeight: 16,
  },
  navBarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3b82f6',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    boxShadow: '0px 3px 0px 0px #1d4ed8',
  },
  navBtnDisabled: {
    backgroundColor: '#94a3b8',
    boxShadow: 'none',
    opacity: 0.6,
  },
  navBtnNext: {
    backgroundColor: '#f97316',
    boxShadow: '0px 3px 0px 0px #c2410c',
  },
  navBtnSubmit: {
    backgroundColor: '#16a34a',
    boxShadow: '0px 3px 0px 0px #15803d',
  },
  navBtnText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 13,
    color: '#ffffff',
  },
  footerSection: {
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  footerSectionLandscape: {
    marginTop: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  mascotBox: {
    width: 100,
    height: 90,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleBox: {
    width: '100%',
    alignItems: 'center',
  },
  mainActionButton: {
    width: '100%',
    marginTop: 4,
  },
});
