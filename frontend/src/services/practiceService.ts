import { ApiError } from '../types/api';
import type {
  PracticeAnswerResult,
  PracticeCatalog,
  PracticeSession,
  PracticeSummary,
  PracticeTopic,
} from '../types';
import { config } from '../utils/config';
import { http } from './http';

const MOCK_MESSAGE = 'Chế độ mock chưa hỗ trợ luyện tập theo chủ đề — hãy chạy với backend thật.';
/** Câu tự luận do Gemini chấm có thể mất tới ~12 giây */
const GRADE_TIMEOUT_MS = 30_000;

/** Ôn tập nhanh / luyện theo chủ đề (máy chủ chọn câu, chấm ngay từng câu). */
export const practiceService = {
  async topics(): Promise<Record<PracticeTopic, number>> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.get<Record<PracticeTopic, number>>('/practice/topics');
  },

  /** Chủ đề từ vựng + thì ngữ pháp. */
  async catalog(): Promise<PracticeCatalog> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.get<PracticeCatalog>('/practice/catalog');
  },

  /** `sub`: chủ đề từ vựng / thì — lần đầu Cú AI soạn câu cho mục đó (có thể mất vài giây). */
  async start(topic: PracticeTopic, count = 10, sub?: string): Promise<PracticeSession> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<PracticeSession>(
      '/practice/start',
      { topic, count, sub },
      sub ? { timeout: 45_000 } : undefined,
    );
  },

  async answer(
    sessionId: string,
    questionId: number,
    choiceId: number | null,
    answerText?: string,
  ): Promise<PracticeAnswerResult> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<PracticeAnswerResult>(
      `/practice/${sessionId}/answer`,
      { questionId, choiceId, answerText },
      { timeout: GRADE_TIMEOUT_MS },
    );
  },

  async finish(sessionId: string): Promise<PracticeSummary> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<PracticeSummary>(`/practice/${sessionId}/finish`);
  },
};
