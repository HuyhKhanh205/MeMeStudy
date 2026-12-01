import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import { adminService } from '../services/adminService';
import { aiService } from '../services/aiService';
import { attemptService } from '../services/attemptService';
import { classService } from '../services/classService';
import { examService } from '../services/examService';
import { toApiError } from '../services/http';
import { practiceService } from '../services/practiceService';
import { progressService } from '../services/progressService';
import { questionService } from '../services/questionService';
import { roundService } from '../services/roundService';
import { teacherService } from '../services/teacherService';
import type {
  AccountStatus,
  AdminSeason,
  AdminStats,
  AdminUserDetail,
  AdminUserPage,
  AdminUserQuery,
  AiExplainRequest,
  AiExplainResult,
  Attempt,
  AttemptResult,
  AuditEntry,
  ClassDetail,
  ClassSummary,
  CreateExamRequest,
  CreateSeasonRequest,
  CreatedExam,
  CreatedStudent,
  DraftQuestion,
  ExamDetail,
  ExamDraft,
  ExamImportRequest,
  ExamSettings,
  ExamSettingsUpdate,
  ExamSummary,
  GenerateExamRequest,
  Leaderboard,
  MediaUploadRequest,
  MistakeNotebook,
  MistakeReviewResult,
  MyClass,
  PracticeAnswerResult,
  PracticeCatalog,
  PracticeSession,
  PracticeSummary,
  PracticeTopic,
  ProgressSummary,
  Question,
  Role,
  Round,
  SubmitRequest,
  TeacherOverview,
  UpdateRoundRequest,
  UploadedMedia,
} from '../types';

/** Lỗi lưu trong Redux phải là object thường (serializable), không phải instance ApiError. */
export interface ApiErrorShape {
  status: number;
  message: string;
}

/**
 * Bọc một hàm service (axios thật hoặc mock khi EXPO_PUBLIC_USE_MOCK=true)
 * thành kết quả { data } | { error } mà RTK Query yêu cầu.
 */
async function run<T>(fn: () => Promise<T>): Promise<{ data: T } | { error: ApiErrorShape }> {
  try {
    return { data: await fn() };
  } catch (e) {
    const err = toApiError(e);
    return { error: { status: err.status, message: err.message } };
  }
}

/**
 * RTK Query API slice.
 * Không dùng baseQuery riêng: mọi request vẫn đi qua src/services (axios + interceptor Bearer
 * + chuẩn hoá lỗi), RTK Query lo phần cache, loading, refetch và invalidation.
 */
export const api = createApi({
  reducerPath: 'api',
  baseQuery: fakeBaseQuery<ApiErrorShape>(),
  tagTypes: ['Round', 'Result', 'Question', 'Exam', 'Class', 'Progress', 'Admin'],
  // Quay lại màn hình sau 30s thì tự tải lại dữ liệu.
  refetchOnMountOrArgChange: 30,
  endpoints: (build) => ({
    getRounds: build.query<Round[], void>({
      queryFn: () => run(roundService.list),
      providesTags: (rounds) => [
        { type: 'Round', id: 'LIST' },
        ...(rounds ?? []).map((r) => ({ type: 'Round' as const, id: r.id })),
      ],
    }),

    getMyResults: build.query<AttemptResult[], void>({
      queryFn: () => run(attemptService.myResults),
      providesTags: [{ type: 'Result', id: 'LIST' }],
    }),

    getQuestions: build.query<Question[], void>({
      queryFn: () => run(questionService.list),
      providesTags: [{ type: 'Question', id: 'LIST' }],
    }),

    /** Tạo lượt thi mới — là mutation vì mỗi lần gọi tạo một attempt trên server. */
    startAttempt: build.mutation<Attempt, number>({
      queryFn: (roundId) => run(() => attemptService.start(roundId)),
    }),

    submitAttempt: build.mutation<AttemptResult, { attemptId: number; body: SubmitRequest }>({
      queryFn: ({ attemptId, body }) => run(() => attemptService.submit(attemptId, body)),
      // Nộp bài xong thì màn Lịch sử tự tải lại.
      invalidatesTags: [{ type: 'Result', id: 'LIST' }],
    }),

    /** AI basic: hỏi Cú AI vì sao đáp án đã chọn chưa đúng (POST /ai/explain). */
    explainAnswer: build.mutation<AiExplainResult, AiExplainRequest>({
      queryFn: (body) => run(() => aiService.explain(body)),
    }),

    /** Giáo viên: danh sách bài thi (bài gốc của vòng + đề tải lên). */
    getExams: build.query<ExamSummary[], void>({
      queryFn: () => run(examService.list),
      providesTags: [{ type: 'Exam', id: 'LIST' }],
    }),

    /** Tải đề lên: Gemini đọc file → bản nháp (chưa lưu). */
    importExamFile: build.mutation<ExamDraft, ExamImportRequest>({
      queryFn: (body) => run(() => examService.importFile(body)),
    }),

    /** Gemini soạn đề theo chủ đề → bản nháp (chưa lưu). */
    generateExam: build.mutation<ExamDraft, GenerateExamRequest>({
      queryFn: (body) => run(() => examService.generate(body)),
    }),

    /** Tải ảnh / audio cho câu hỏi khi soạn đề → "media:<id>" để gắn vào câu. */
    uploadMedia: build.mutation<UploadedMedia, MediaUploadRequest>({
      queryFn: (body) => run(() => examService.uploadMedia(body)),
    }),

    /** Lưu bản nháp thành bài kiểm tra → danh sách đề và câu hỏi tự tải lại. */
    createExam: build.mutation<CreatedExam, CreateExamRequest>({
      queryFn: (body) => run(() => examService.create(body)),
      invalidatesTags: [
        { type: 'Exam', id: 'LIST' },
        { type: 'Question', id: 'LIST' },
      ],
    }),

    /** Giao diện giáo viên: số liệu tổng quan (tải lại khi tạo / xoá đề). */
    getTeacherOverview: build.query<TeacherOverview, void>({
      queryFn: () => run(teacherService.overview),
      providesTags: [{ type: 'Exam', id: 'LIST' }],
    }),

    /** Chi tiết đề: câu hỏi + bảng điểm học sinh. */
    getExamDetail: build.query<ExamDetail, number>({
      queryFn: (examId) => run(() => teacherService.examDetail(examId)),
      providesTags: (_r, _e, examId) => [{ type: 'Exam', id: examId }],
    }),

    /** Lưu cài đặt đề → chi tiết, danh sách đề và tổng quan tự tải lại. */
    updateExamSettings: build.mutation<ExamDetail, { examId: number; body: ExamSettingsUpdate }>({
      queryFn: ({ examId, body }) => run(() => teacherService.updateSettings(examId, body)),
      invalidatesTags: (_r, _e, { examId }) => [
        { type: 'Exam', id: 'LIST' },
        { type: 'Exam', id: examId },
      ],
    }),

    updateExamQuestions: build.mutation<ExamDetail, { examId: number; questions: DraftQuestion[] }>(
      {
        queryFn: ({ examId, questions }) =>
          run(() => teacherService.updateQuestions(examId, questions)),
        invalidatesTags: (_r, _e, { examId }) => [
          { type: 'Exam', id: 'LIST' },
          { type: 'Exam', id: examId },
          { type: 'Question', id: 'LIST' },
        ],
      },
    ),

    duplicateExam: build.mutation<{ examId: number }, number>({
      queryFn: (examId) => run(() => teacherService.duplicate(examId)),
      invalidatesTags: [
        { type: 'Exam', id: 'LIST' },
        { type: 'Question', id: 'LIST' },
      ],
    }),

    saveAttemptComment: build.mutation<
      void,
      { examId: number; attemptId: number; comment: string }
    >({
      queryFn: ({ examId, attemptId, comment }) =>
        run(() => teacherService.saveComment(examId, attemptId, comment)),
      invalidatesTags: (_r, _e, { examId }) => [{ type: 'Exam', id: examId }],
    }),

    /** Cho học sinh làm lại (xoá bài làm). */
    resetAttempt: build.mutation<void, { examId: number; attemptId: number }>({
      queryFn: ({ examId, attemptId }) => run(() => teacherService.resetAttempt(examId, attemptId)),
      invalidatesTags: (_r, _e, { examId }) => [
        { type: 'Exam', id: 'LIST' },
        { type: 'Exam', id: examId },
      ],
    }),

    deleteExam: build.mutation<void, number>({
      queryFn: (examId) => run(() => examService.remove(examId)),
      invalidatesTags: [
        { type: 'Exam', id: 'LIST' },
        { type: 'Question', id: 'LIST' },
      ],
    }),

    // ---------------- Lớp học
    getClasses: build.query<ClassSummary[], void>({
      queryFn: () => run(classService.list),
      providesTags: [{ type: 'Class', id: 'LIST' }],
    }),

    getClassDetail: build.query<ClassDetail, number>({
      queryFn: (id) => run(() => classService.detail(id)),
      providesTags: (_r, _e, id) => [{ type: 'Class', id }],
    }),

    createClass: build.mutation<ClassDetail, string>({
      queryFn: (name) => run(() => classService.create(name)),
      invalidatesTags: [{ type: 'Class', id: 'LIST' }],
    }),

    renameClass: build.mutation<ClassDetail, { id: number; name: string }>({
      queryFn: ({ id, name }) => run(() => classService.rename(id, name)),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Class', id: 'LIST' },
        { type: 'Class', id },
      ],
    }),

    deleteClass: build.mutation<void, number>({
      queryFn: (id) => run(() => classService.remove(id)),
      invalidatesTags: [
        { type: 'Class', id: 'LIST' },
        { type: 'Class', id: 'EXAM' },
      ],
    }),

    regenerateClassCode: build.mutation<{ code: string }, number>({
      queryFn: (id) => run(() => classService.regenerateCode(id)),
      invalidatesTags: (_r, _e, id) => [
        { type: 'Class', id: 'LIST' },
        { type: 'Class', id },
      ],
    }),

    removeClassMember: build.mutation<ClassDetail, { id: number; userId: number }>({
      queryFn: ({ id, userId }) => run(() => classService.removeMember(id, userId)),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Class', id: 'LIST' },
        { type: 'Class', id },
      ],
    }),

    createStudents: build.mutation<CreatedStudent[], { id: number; names: string[] }>({
      queryFn: ({ id, names }) => run(() => classService.createStudents(id, names)),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Class', id: 'LIST' },
        { type: 'Class', id },
      ],
    }),

    getExamClasses: build.query<number[], number>({
      queryFn: (examId) => run(() => classService.examClasses(examId)),
      providesTags: [{ type: 'Class', id: 'EXAM' }],
    }),

    setExamClasses: build.mutation<number[], { examId: number; classIds: number[] }>({
      queryFn: ({ examId, classIds }) => run(() => classService.setExamClasses(examId, classIds)),
      invalidatesTags: [
        { type: 'Class', id: 'EXAM' },
        { type: 'Class', id: 'LIST' },
      ],
    }),

    getMyClasses: build.query<MyClass[], void>({
      queryFn: () => run(classService.mine),
      providesTags: [{ type: 'Class', id: 'MINE' }],
    }),

    joinClass: build.mutation<MyClass, string>({
      queryFn: (code) => run(() => classService.join(code)),
      invalidatesTags: [{ type: 'Class', id: 'MINE' }],
    }),

    // ---------------- Tiến độ: XP, bảng xếp hạng, sổ tay lỗi sai
    getProgress: build.query<ProgressSummary, void>({
      queryFn: () => run(progressService.summary),
      providesTags: [{ type: 'Progress', id: 'SUMMARY' }],
    }),

    getLeaderboard: build.query<Leaderboard, { scope: 'class' | 'all'; period: 'week' | 'all' }>({
      queryFn: ({ scope, period }) => run(() => progressService.leaderboard(scope, period)),
      providesTags: [{ type: 'Progress', id: 'BOARD' }],
    }),

    getMistakes: build.query<MistakeNotebook, void>({
      queryFn: () => run(progressService.mistakes),
      providesTags: [{ type: 'Progress', id: 'MISTAKES' }],
    }),

    /** Không invalidates sổ tay ngay (đang trong phiên ôn) — màn tự refetch khi ôn xong. */
    reviewMistake: build.mutation<
      MistakeReviewResult,
      { questionId: number; choiceId: number | null; answerText?: string }
    >({
      queryFn: ({ questionId, choiceId, answerText }) =>
        run(() => progressService.review(questionId, choiceId, answerText)),
      invalidatesTags: [
        { type: 'Progress', id: 'SUMMARY' },
        { type: 'Progress', id: 'BOARD' },
      ],
    }),

    // ---------------- Ôn tập nhanh / luyện theo chủ đề
    getPracticeCatalog: build.query<PracticeCatalog, void>({
      queryFn: () => run(practiceService.catalog),
    }),

    startPractice: build.mutation<
      PracticeSession,
      { topic: PracticeTopic; count?: number; sub?: string }
    >({
      queryFn: ({ topic, count, sub }) => run(() => practiceService.start(topic, count, sub)),
    }),

    answerPractice: build.mutation<
      PracticeAnswerResult,
      { sessionId: string; questionId: number; choiceId: number | null; answerText?: string }
    >({
      queryFn: ({ sessionId, questionId, choiceId, answerText }) =>
        run(() => practiceService.answer(sessionId, questionId, choiceId, answerText)),
    }),

    finishPractice: build.mutation<PracticeSummary, string>({
      queryFn: (sessionId) => run(() => practiceService.finish(sessionId)),
      invalidatesTags: [
        { type: 'Progress', id: 'SUMMARY' },
        { type: 'Progress', id: 'BOARD' },
        { type: 'Progress', id: 'MISTAKES' },
      ],
    }),

    // ---------------- Quản trị viên
    getAdminStats: build.query<AdminStats, void>({
      queryFn: () => run(adminService.stats),
      providesTags: [{ type: 'Admin', id: 'STATS' }],
    }),

    getAdminUsers: build.query<AdminUserPage, AdminUserQuery>({
      queryFn: (q) => run(() => adminService.users(q)),
      providesTags: [{ type: 'Admin', id: 'USERS' }],
    }),

    getAdminUser: build.query<AdminUserDetail, number>({
      queryFn: (id) => run(() => adminService.user(id)),
      providesTags: (_r, _e, id) => [{ type: 'Admin', id: `USER-${id}` }],
    }),

    createAdminUser: build.mutation<
      { user: AdminUserDetail; password: string },
      { fullName: string; username: string; role: Role }
    >({
      queryFn: (body) => run(() => adminService.createUser(body)),
      invalidatesTags: [
        { type: 'Admin', id: 'USERS' },
        { type: 'Admin', id: 'STATS' },
        { type: 'Admin', id: 'AUDIT' },
      ],
    }),

    setUserStatus: build.mutation<AdminUserDetail, { id: number; status: AccountStatus }>({
      queryFn: ({ id, status }) => run(() => adminService.setStatus(id, status)),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Admin', id: 'USERS' },
        { type: 'Admin', id: `USER-${id}` },
        { type: 'Admin', id: 'STATS' },
        { type: 'Admin', id: 'AUDIT' },
      ],
    }),

    setUserRole: build.mutation<AdminUserDetail, { id: number; role: Role }>({
      queryFn: ({ id, role }) => run(() => adminService.setRole(id, role)),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Admin', id: 'USERS' },
        { type: 'Admin', id: `USER-${id}` },
        { type: 'Admin', id: 'STATS' },
        { type: 'Admin', id: 'AUDIT' },
      ],
    }),

    resetUserPassword: build.mutation<{ password: string }, number>({
      queryFn: (id) => run(() => adminService.resetPassword(id)),
      invalidatesTags: [{ type: 'Admin', id: 'AUDIT' }],
    }),

    getAdminSeasons: build.query<AdminSeason[], void>({
      queryFn: () => run(adminService.seasons),
      providesTags: [{ type: 'Admin', id: 'SEASONS' }],
    }),

    createSeason: build.mutation<AdminSeason[], CreateSeasonRequest>({
      queryFn: (body) => run(() => adminService.createSeason(body)),
      invalidatesTags: [
        { type: 'Admin', id: 'SEASONS' },
        { type: 'Admin', id: 'AUDIT' },
      ],
    }),

    activateSeason: build.mutation<AdminSeason[], string>({
      queryFn: (id) => run(() => adminService.activateSeason(id)),
      invalidatesTags: [
        { type: 'Admin', id: 'SEASONS' },
        { type: 'Admin', id: 'AUDIT' },
        { type: 'Round', id: 'LIST' },
        { type: 'Exam', id: 'LIST' },
      ],
    }),

    updateRound: build.mutation<AdminSeason[], { id: number; body: UpdateRoundRequest }>({
      queryFn: ({ id, body }) => run(() => adminService.updateRound(id, body)),
      invalidatesTags: [
        { type: 'Admin', id: 'SEASONS' },
        { type: 'Admin', id: 'AUDIT' },
        { type: 'Round', id: 'LIST' },
      ],
    }),

    updateRoundSettings: build.mutation<{ updated: number }, { id: number; body: ExamSettings }>({
      queryFn: ({ id, body }) => run(() => adminService.updateRoundSettings(id, body)),
      invalidatesTags: ['Exam', { type: 'Admin', id: 'AUDIT' }, { type: 'Round', id: 'LIST' }],
    }),

    getAuditLog: build.query<AuditEntry[], { action?: string; before?: number; limit?: number }>({
      queryFn: (params) => run(() => adminService.audit(params)),
      providesTags: [{ type: 'Admin', id: 'AUDIT' }],
    }),

    leaveClass: build.mutation<MyClass[], number>({
      queryFn: (id) => run(() => classService.leave(id)),
      invalidatesTags: [{ type: 'Class', id: 'MINE' }],
    }),
  }),
});

export const {
  useGetRoundsQuery,
  useGetMyResultsQuery,
  useGetQuestionsQuery,
  useStartAttemptMutation,
  useSubmitAttemptMutation,
  useExplainAnswerMutation,
  useGetExamsQuery,
  useImportExamFileMutation,
  useGenerateExamMutation,
  useUploadMediaMutation,
  useCreateExamMutation,
  useDeleteExamMutation,
  useGetTeacherOverviewQuery,
  useGetExamDetailQuery,
  useUpdateExamSettingsMutation,
  useDuplicateExamMutation,
  useResetAttemptMutation,
  useSaveAttemptCommentMutation,
  useUpdateExamQuestionsMutation,
  useGetClassesQuery,
  useGetClassDetailQuery,
  useCreateClassMutation,
  useRenameClassMutation,
  useDeleteClassMutation,
  useRegenerateClassCodeMutation,
  useRemoveClassMemberMutation,
  useCreateStudentsMutation,
  useGetExamClassesQuery,
  useSetExamClassesMutation,
  useGetMyClassesQuery,
  useJoinClassMutation,
  useLeaveClassMutation,
  useGetAdminStatsQuery,
  useGetAdminUsersQuery,
  useGetAdminUserQuery,
  useCreateAdminUserMutation,
  useSetUserStatusMutation,
  useSetUserRoleMutation,
  useResetUserPasswordMutation,
  useGetAdminSeasonsQuery,
  useCreateSeasonMutation,
  useActivateSeasonMutation,
  useUpdateRoundMutation,
  useUpdateRoundSettingsMutation,
  useGetAuditLogQuery,
  useGetProgressQuery,
  useGetLeaderboardQuery,
  useGetMistakesQuery,
  useReviewMistakeMutation,
  useStartPracticeMutation,
  useGetPracticeCatalogQuery,
  useAnswerPracticeMutation,
  useFinishPracticeMutation,
} = api;

/** Lấy chuỗi lỗi hiển thị từ `error` của hook RTK Query. */
export function queryErrorMessage(error: unknown): string | null {
  if (!error) return null;
  if (typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return 'Đã xảy ra lỗi không xác định.';
}
