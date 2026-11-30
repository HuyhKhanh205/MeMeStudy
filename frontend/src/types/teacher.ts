/** Giao diện giáo viên: số liệu tổng quan và kết quả học sinh theo đề. */
import type { ExamSummary } from './examImport';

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
}

export interface ExamStats {
  submissionCount: number;
  averageScore: number | null;
  highestScore: number | null;
  lowestScore: number | null;
}

/** GET /exams/{id} */
export interface ExamDetail {
  exam: ExamSummary;
  stats: ExamStats;
  results: SubmissionRow[];
  questions: TeacherQuestion[];
}
