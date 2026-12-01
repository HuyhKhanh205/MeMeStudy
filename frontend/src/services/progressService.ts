import { ApiError } from '../types/api';
import type { Leaderboard, MistakeNotebook, MistakeReviewResult, ProgressSummary } from '../types';
import { config } from '../utils/config';
import { http } from './http';

const MOCK_MESSAGE = 'Chế độ mock chưa hỗ trợ — hãy chạy với backend thật.';

/** XP, bảng xếp hạng, sổ tay lỗi sai. Cần backend + MariaDB. */
export const progressService = {
  async summary(): Promise<ProgressSummary> {
    if (config.useMock) {
      return { xp: 0, level: 1, levelXp: 0, nextLevelXp: 200, streakDays: 0 };
    }
    return http.get<ProgressSummary>('/progress');
  },

  async leaderboard(scope: 'class' | 'all', period: 'week' | 'all'): Promise<Leaderboard> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.get<Leaderboard>('/progress/leaderboard', {
      params: { scope, period },
    });
  },

  async mistakes(): Promise<MistakeNotebook> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.get<MistakeNotebook>('/progress/mistakes');
  },

  async review(
    questionId: number,
    choiceId: number | null,
    answerText?: string,
  ): Promise<MistakeReviewResult> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    // Câu tự luận do AI chấm có thể mất tới ~12 giây
    return http.post<MistakeReviewResult>(
      `/progress/mistakes/${questionId}/review`,
      { choiceId, answerText },
      { timeout: 30_000 },
    );
  },
};
