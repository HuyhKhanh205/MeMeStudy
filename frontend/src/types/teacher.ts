/** Giao diện giáo viên: số liệu tổng quan, kết quả học sinh theo đề, cài đặt đề. */
import type { ExamSummary } from './examImport';

/** Khi học sinh được xem điểm. */
export type ScorePolicy = 'IMMEDIATE' | 'AFTER_CLOSE' | 'HIDDEN';
/** Khi học sinh được xem lại bài (đáp án đúng, lời giải). */
export type ReviewPolicy = 'IMMEDIATE' | 'AFTER_CLOSE' | 'AFTER_TIME' | 'NEVER';
/** Trạng thái đề lúc này: ẩn / chờ tới giờ mở / đang mở / đã đóng. */
export type ExamStatus = 'HIDDEN' | 'SCHEDULED' | 'OPEN' | 'CLOSED';

/** Cài đặt đề (GET /exams/{id} → settings; PUT /exams/{id}/settings). Thời điểm dạng ISO-8601 hoặc null. */
export interface ExamSettings {
  visible: boolean;
  openAt: string | null;
  closeAt: string | null;
  maxAttempts: number;
  scorePolicy: ScorePolicy;
  reviewPolicy: ReviewPolicy;
  reviewAt: string | null;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  allowPractice: boolean;
  /** Chặn chụp / quay màn hình khi làm bài (Android, iOS). */
  preventScreenshot: boolean;
  /** Tự nộp bài khi rời ứng dụng quá số lần này; 0 = chỉ ghi nhận. */
  maxLeaves: number;
}

export interface ExamSettingsUpdate extends ExamSettings {
  title: string;
  durationMinutes: number;
}

/** Một bài nộp chính thức của học sinh (không tính lượt ôn tập). */
export interface SubmissionRow {
  attemptId: number;
  studentId: number;
  studentName: string;
  className?: string | null;
  score: number;
  correctCount: number;
  totalQuestions: number;
  durationSeconds?: number | null;
  submittedAt: string;
  /** Nộp sau khi hết giờ bao nhiêu giây (máy chủ tính). */
  lateSeconds?: number;
  /** Số lần rời ứng dụng trong lúc làm bài. */
  leaveCount?: number;
  /** Nhận xét của giáo viên cho bài làm. */
  teacherComment?: string | null;
  /** Chỉ có ở danh sách "bài nộp gần đây". */
  examId?: number;
  examTitle?: string;
  roundTitle?: string;
  teacherExam?: boolean;
}

/** GET /teacher/overview */
export interface TeacherOverview {
  studentCount: number;
  examCount: number;
  teacherExamCount: number;
  questionCount: number;
  submissionCount: number;
  averageScore: number | null;
  recentSubmissions: SubmissionRow[];
}

/** Câu hỏi đầy đủ (kèm đáp án) — chỉ giáo viên thấy. */
export interface TeacherQuestion {
  id: number;
  examId?: number | null;
  type?: 'TEXT' | 'IMAGE' | 'LISTENING' | string;
  content: string;
  choices: { id: number; content: string }[];
  correctChoiceId?: number;
  imageUrl?: string | null;
  audioUrl?: string | null;
  explanation?: string | null;
  /** 'SHORT' = tự luận ngắn (không có lựa chọn, có đáp án mẫu `answerText`) */
  answerType?: 'CHOICE' | 'SHORT';
  answerText?: string | null;
}

export interface ExamStats {
  submissionCount: number;
  averageScore: number | null;
  highestScore: number | null;
  lowestScore: number | null;
}

/** Thống kê một câu: số lượt trả lời, đúng, bỏ trống, số lượt chọn mỗi đáp án (theo id lựa chọn). */
export interface QuestionStat {
  questionId: number;
  answered: number;
  correct: number;
  blank: number;
  choiceCounts: Record<string, number>;
}

/** GET /exams/{id} */
export interface ExamDetail {
  exam: ExamSummary;
  settings: ExamSettings;
  stats: ExamStats;
  results: SubmissionRow[];
  questions: TeacherQuestion[];
  questionStats?: QuestionStat[];
}
