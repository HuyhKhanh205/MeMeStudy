import { ApiError } from '../../types/api';
import type {
  AiExplainRequest,
  AiExplainResult,
  Attempt,
  AttemptResult,
  AuthResponse,
  ChangePasswordRequest,
  LoginRequest,
  Question,
  RegisterRequest,
  Round,
  SubmitRequest,
  UpdateProfileRequest,
  User,
} from '../../types';
import { config } from '../../utils/config';
import { tokenStorage } from '../../utils/tokenStorage';
import { http } from '../http';
import {
  getRuntimeAttempts,
  mockAccounts,
  mockExams,
  mockQuestions,
  mockQuestionsData,
  mockRounds,
  saveRuntimeAttempt,
  studentInfo,
  teacherAssignments,
  syncUserDataFromBackend,
  type ExamAttempt,
  type MockQuestionItem,
  type SeasonRound,
} from './data';

type Owned<T> = T & { userId: number };

const delay = (ms = 250) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const tokenFor = (user: User) => `mock-token-${user.id}`;

// Lưu attempt đang làm dở
const activeAttempts = new Map<
  number,
  Owned<Attempt> & { examId: number; examOrder: number; seasonId: string }
>();
let nextAttemptId = 2000;
let nextUserId = 100;

async function currentUser(): Promise<User> {
  const token = await tokenStorage.get();
  const account = mockAccounts.find((a) => token === tokenFor(a.user));
  if (!account) {
    // Mặc định fallback về tài khoản học sinh user
    return mockAccounts[0].user;
  }
  return account.user;
}

function stripOwner<T>({ userId: _userId, ...rest }: Owned<T>): T {
  return rest as T;
}

const toRound = (r: SeasonRound): Round => ({
  id: r.id,
  title: r.title,
  description: r.description,
  durationMinutes: r.durationMinutes,
  questionCount: r.questionCount,
  isOpen: r.isOpen,
});

export const mockApi = {
  async login({ username, password }: LoginRequest): Promise<AuthResponse> {
    await delay();
    const account = mockAccounts.find((a) => a.user.username === username.trim());
    if (!account || account.password !== password) {
      throw new ApiError('Sai tên đăng nhập hoặc mật khẩu.', 401);
    }
    return { token: tokenFor(account.user), user: account.user };
  },

  async register({ username, password, fullName, role }: RegisterRequest): Promise<AuthResponse> {
    await delay();
    if (mockAccounts.some((a) => a.user.username === username.trim())) {
      throw new ApiError('Tên đăng nhập đã tồn tại.', 409);
    }
    const nextRole = role === 'TEACHER' || role === 'ADMIN' ? role : 'USER';
    const user: User = {
      id: nextUserId++,
      username: username.trim(),
      fullName: fullName.trim(),
      gender: '',
      birthDate: '',
      className: '',
      role: nextRole,
    };
    mockAccounts.push({ password, user });
    return { token: tokenFor(user), user };
  },

  async me(): Promise<User> {
    await delay(100);
    return currentUser();
  },

  async updateProfile({
    fullName,
    gender,
    birthDate,
    className,
  }: UpdateProfileRequest): Promise<User> {
    await delay(150);
    const user = await currentUser();
    const account = mockAccounts.find((a) => a.user.id === user.id) ?? mockAccounts[0];
    const cleanName = fullName.trim() || account.user.fullName;
    account.user = {
      ...account.user,
      fullName: cleanName,
      gender: gender.trim(),
      birthDate: birthDate.trim(),
      className: className.trim(),
    };
    studentInfo.name = cleanName;
    return account.user;
  },

  async changePassword({ currentPassword, newPassword }: ChangePasswordRequest): Promise<void> {
    await delay(150);
    const user = await currentUser();
    const account = mockAccounts.find((a) => a.user.id === user.id) ?? mockAccounts[0];
    if (account.password !== currentPassword) {
      throw new ApiError('Mật khẩu hiện tại không đúng.', 400);
    }
    account.password = newPassword;
  },

  async listRounds(): Promise<Round[]> {
    await delay();
    return mockRounds.map(toRound);
  },

  /**
   * Bắt đầu một lượt làm bài thi (hỗ trợ truyền examId cụ thể trong vòng)
   * Nếu EXPO_PUBLIC_USE_MOCK=false, gọi trực tiếp Backend MariaDB API.
   * Lỗi mạng/máy chủ được ném ra cho màn hình xử lý — KHÔNG lặng lẽ chuyển sang chấm cục bộ,
   * vì như vậy học sinh thấy điểm nhưng bài làm không được lưu vào database.
   */
  async startAttempt(
    roundId: number,
    targetExamId?: number,
    mode: 'exam' | 'practice' = 'exam',
  ): Promise<Attempt> {
    if (!config.useMock) {
      // Máy chủ kiểm tra theo chế độ: chính thức (giờ mở, số lần) hay ôn tập (đã được xem lại chưa)
      const params = [
        targetExamId != null ? `examId=${targetExamId}` : '',
        mode === 'practice' ? 'mode=practice' : '',
      ]
        .filter(Boolean)
        .join('&');
      const query = params ? `?${params}` : '';
      return http.post<Attempt>(`/rounds/${roundId}/attempts${query}`);
    }
    await delay(200);
    const user = await currentUser();
    const round = mockRounds.find((r) => r.id === roundId);
    if (!round) throw new ApiError('Không tìm thấy vòng thi.', 404);
    // Cùng quy tắc với backend (InMemoryStore.checkCanStartExam): đề giáo viên giao và bài đã làm
    // (ôn lại) luôn được làm; còn lại thì vòng phải đang mở với tài khoản này.
    const isAssigned =
      targetExamId != null && teacherAssignments.some((a) => a.examId === targetExamId);
    const doneBefore =
      targetExamId != null && getRuntimeAttempts().some((a) => a.examId === targetExamId);
    if (!isAssigned && !doneBefore && (!round.isOpen || round.status === 'LOCKED')) {
      throw new ApiError(
        'Vòng thi này chưa mở với tài khoản của bạn. Hãy hoàn thành vòng trước nhé!',
        400,
      );
    }

    // Xác định bài thi: nếu không chỉ định, lấy bài đầu tiên chưa làm hoặc bài 1
    const roundExams = mockExams.filter((e) => e.roundId === roundId);
    let chosenExam = targetExamId ? roundExams.find((e) => e.id === targetExamId) : undefined;

    if (!chosenExam) {
      const attempts = getRuntimeAttempts();
      chosenExam =
        roundExams.find((e) => !attempts.some((a) => a.roundId === roundId && a.examId === e.id)) ??
        roundExams[0];
    }

    // Lấy danh sách câu hỏi cho bài thi
    const questionsForExam = this.getQuestionsForExam(chosenExam?.id || 201);

    const now = Date.now();
    const attemptId = nextAttemptId++;
    const duration = chosenExam?.durationMinutes || round.durationMinutes || 15;

    const attempt = {
      id: attemptId,
      userId: user.id,
      roundId: round.id,
      roundTitle: round.title,
      examId: chosenExam?.id || roundId * 100 + 1,
      examOrder: chosenExam?.order ?? 1, // 0 = đề giáo viên tải lên
      seasonId: round.seasonId,
      status: 'IN_PROGRESS' as const,
      startedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + duration * 60_000).toISOString(),
      questions: questionsForExam.map((q) => ({
        id: q.id,
        content: q.content,
        choices: q.choices,
      })),
    };

    activeAttempts.set(attemptId, attempt);
    return stripOwner(attempt);
  },

  /**
   * Lưu nháp đáp án của lượt đang làm (PUT /attempts/{id}/draft) — thoát giữa chừng rồi vào lại trong giờ thì làm
   * tiếp; hết giờ không quay lại thì máy chủ tự nộp với bản nháp. Chế độ mock: không làm gì.
   */
  async saveDraft(attemptId: number, answers: SubmitRequest['answers'], leaveCount: number): Promise<void> {
    if (config.useMock) return;
    await http.put(`/attempts/${attemptId}/draft`, { answers, leaveCount }, { timeout: 8_000 });
  },

  /**
   * Nộp bài thi: chấm điểm (thang 100, mỗi câu đúng = 10đ), lưu vào MariaDB / store và trả về AttemptResult
   */
  async submitAttempt(
    attemptId: number,
    body: SubmitRequest,
    meta?: { durationSeconds?: number; mode?: 'exam' | 'practice'; leaveCount?: number },
  ): Promise<AttemptResult> {
    if (!config.useMock) {
      // Lỗi được ném ra để màn Làm bài báo lỗi và cho nộp lại (giữ nguyên đáp án đã chọn)
      // Câu tự luận ngắn do AI chấm có thể mất tới ~12 giây → chờ lâu hơn mặc định
      const serverResult = await http.post<AttemptResult>(
        `/attempts/${attemptId}/submit`,
        {
          ...body,
          durationSeconds: meta?.durationSeconds,
          mode: meta?.mode ?? 'exam',
          leaveCount: meta?.leaveCount ?? 0,
        },
        { timeout: 30_000 },
      );
      await syncUserDataFromBackend();
      return serverResult;
    }
    await delay(300);
    const user = await currentUser();
    const attempt = activeAttempts.get(attemptId);
    if (!attempt || attempt.userId !== user.id) {
      throw new ApiError('Không tìm thấy lượt thi.', 404);
    }
    if (attempt.status === 'SUBMITTED') {
      throw new ApiError('Bài thi đã được nộp trước đó.', 409);
    }
    attempt.status = 'SUBMITTED';

    // Chấm điểm từng câu
    const review = attempt.questions.map((q) => {
      const answer = body.answers.find((a) => a.questionId === q.id);
      const questionDetail = mockQuestionsData.find((m) => m.id === q.id);
      const isCorrect =
        answer?.choiceId != null &&
        questionDetail?.correctChoiceId != null &&
        answer.choiceId === questionDetail.correctChoiceId;

      return {
        questionId: q.id,
        choiceId: answer?.choiceId ?? null,
        correct: isCorrect,
        explanation: questionDetail?.explanation,
        correctIndex: questionDetail?.correctIndex,
        userIndex: questionDetail?.choices.findIndex((c) => c.id === answer?.choiceId),
      };
    });

    const correctCount = review.filter((r) => r.correct).length;
    const total = attempt.questions.length || 10;
    // Thang điểm 100 theo tỉ lệ câu đúng (đề 10 câu: mỗi câu 10 điểm)
    const score = Math.round((correctCount * 100) / total);
    const nowIso = new Date().toISOString();

    const round = mockRounds.find((r) => r.id === attempt.roundId);
    const exam = mockExams.find((e) => e.id === attempt.examId);

    // Lưu vào lịch sử runtime
    const examAttempt: ExamAttempt = {
      id: attemptId,
      userId: user.id,
      seasonId: attempt.seasonId || round?.seasonId || '2026-2027',
      roundId: attempt.roundId,
      examId: attempt.examId,
      roundTitle: attempt.roundTitle,
      examTitle: exam?.title || `Bài ${attempt.examOrder}`,
      examOrder: attempt.examOrder,
      score,
      correctCount,
      totalQuestions: total,
      submittedAt: nowIso,
      durationSeconds: meta?.durationSeconds,
      mode: meta?.mode || 'exam',
      review,
    };
    saveRuntimeAttempt(examAttempt);

    const result: AttemptResult = {
      attemptId,
      roundId: attempt.roundId,
      roundTitle: attempt.roundTitle,
      correctCount,
      totalQuestions: total,
      score,
      submittedAt: nowIso,
      review: review.map((r) => ({
        questionId: r.questionId,
        correct: r.correct,
        choiceId: r.choiceId,
      })) as any,
    };

    return result;
  },

  /**
   * Lấy lịch sử kết quả của user hiện tại
   */
  async myResults(): Promise<AttemptResult[]> {
    await delay(150);
    const user = await currentUser();
    const userAttempts = getRuntimeAttempts().filter((a) => (a.userId ?? 1) === user.id);
    return userAttempts.map((a) => ({
      attemptId: a.id,
      roundId: a.roundId,
      roundTitle: a.roundTitle,
      score: a.score,
      correctCount: a.correctCount,
      totalQuestions: a.totalQuestions,
      submittedAt: a.submittedAt,
      review: a.review?.map((r) => ({ questionId: r.questionId, correct: r.correct })),
    }));
  },

  async listQuestions(): Promise<Question[]> {
    await delay(100);
    return mockQuestions;
  },

  /**
   * AI basic ở chế độ mock: không gọi AI thật, ghép câu trả lời mẫu từ lời giải có sẵn
   * để demo giao diện khi chưa chạy backend.
   */
  async aiExplain({ questionId, selectedChoiceId }: AiExplainRequest): Promise<AiExplainResult> {
    await delay(900);
    const q = mockQuestionsData.find((item) => item.id === questionId);
    if (!q) throw new ApiError('Không tìm thấy câu hỏi.', 404);
    const picked = q.choices.find((c) => c.id === selectedChoiceId)?.content;
    const correct =
      q.choices.find((c) => c.id === q.correctChoiceId)?.content ?? q.options[q.correctIndex];
    const opening = picked
      ? `Bạn chọn "${picked}" nhưng đáp án đúng là "${correct}".`
      : `Bạn chưa chọn đáp án; đáp án đúng là "${correct}".`;
    return {
      explanation: `${opening} ${q.explanation} Mẹo: đọc kỹ từ khoá trong câu trước khi chọn nhé!`,
      source: 'mock',
      notice: 'Chế độ mock: câu trả lời mẫu, chưa gọi AI thật.',
    };
  },

  /** Lấy danh sách câu hỏi chi tiết theo bài thi */
  getQuestionsForExam(examId: number): MockQuestionItem[] {
    const questions = mockQuestionsData.filter((q) => q.examId === examId);
    if (questions.length > 0) return questions;
    // Ánh xạ theo thứ tự bài (Bài 1 -> 201, Bài 2 -> 202, Bài 3 -> 203) để đủ 10 câu đa dạng
    const order = examId % 10;
    const fallbackExamId = order === 2 ? 202 : order === 3 ? 203 : 201;
    const fallbackQuestions = mockQuestionsData.filter((q) => q.examId === fallbackExamId);
    return fallbackQuestions.length > 0 ? fallbackQuestions : mockQuestionsData.slice(0, 10);
  },
};
