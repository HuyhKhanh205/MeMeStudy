import { ApiError } from '../types/api';
import type { ExamDetail, SubmissionRow, TeacherOverview, TeacherQuestion } from '../types';
import { config } from '../utils/config';
import { examService } from './examService';
import { http } from './http';
import {
  getAllRuntimeAttempts,
  mockAccounts,
  mockExams,
  mockQuestionsData,
  type ExamAttempt,
} from './mock/data';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Bài chính thức (không tính ôn tập) của tài khoản học sinh — giống điều kiện ở backend. */
function studentExamAttempts(): ExamAttempt[] {
  const students = new Set(
    mockAccounts.filter((a) => a.user.role === 'USER').map((a) => a.user.id),
  );
  return getAllRuntimeAttempts().filter(
    (a) => (a.mode ?? 'exam') === 'exam' && students.has(a.userId ?? 1),
  );
}

function toRow(a: ExamAttempt): SubmissionRow {
  const student = mockAccounts.find((acc) => acc.user.id === (a.userId ?? 1))?.user;
  return {
    attemptId: a.id,
    studentId: a.userId ?? 1,
    studentName: student?.fullName ?? 'Học sinh',
    className: student?.className ?? null,
    score: a.score,
    correctCount: a.correctCount,
    totalQuestions: a.totalQuestions,
    durationSeconds: a.durationSeconds ?? null,
    submittedAt: a.submittedAt,
    examId: a.examId,
    examTitle: a.examTitle,
    roundTitle: a.roundTitle,
    teacherExam: a.examOrder === 0,
  };
}

const average = (scores: number[]) =>
  scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : null;

/** Số liệu cho giao diện giáo viên (Tổng quan, Chi tiết đề). */
export const teacherService = {
  async overview(): Promise<TeacherOverview> {
    if (!config.useMock) return http.get<TeacherOverview>('/teacher/overview');
    await delay(200);
    const attempts = studentExamAttempts();
    return {
      studentCount: mockAccounts.filter((a) => a.user.role === 'USER').length,
      examCount: mockExams.length,
      teacherExamCount: mockExams.filter((e) => e.order === 0).length,
      questionCount: mockQuestionsData.length,
      submissionCount: attempts.length,
      averageScore: average(attempts.map((a) => a.score)),
      recentSubmissions: [...attempts]
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
        .slice(0, 8)
        .map(toRow),
    };
  },

  async examDetail(examId: number): Promise<ExamDetail> {
    if (!config.useMock) return http.get<ExamDetail>(`/exams/${examId}`);
    const exam = (await examService.list()).find((e) => e.id === examId);
    if (!exam) throw new ApiError('Không tìm thấy đề.', 404);
    const results = studentExamAttempts()
      .filter((a) => a.examId === examId)
      .map(toRow)
      .sort((a, b) => b.score - a.score);
    const scores = results.map((r) => r.score);
    const questions: TeacherQuestion[] = mockQuestionsData
      .filter((q) => q.examId === examId)
      .map((q) => ({
        id: q.id,
        examId: q.examId,
        type: q.type,
        content: q.content,
        choices: q.choices,
        correctChoiceId: q.correctChoiceId,
        imageUrl: q.imageUrl ?? null,
        audioUrl: q.audioUrl ?? null,
        explanation: q.explanation,
      }));
    return {
      exam: { ...exam, submissionCount: results.length, averageScore: average(scores) },
      stats: {
        submissionCount: results.length,
        averageScore: average(scores),
        highestScore: scores.length ? Math.max(...scores) : null,
        lowestScore: scores.length ? Math.min(...scores) : null,
      },
      results,
      questions,
    };
  },
};
