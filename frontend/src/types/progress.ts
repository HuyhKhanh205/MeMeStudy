/** Tiến độ học sinh: XP, bảng xếp hạng, sổ tay lỗi sai (ôn theo hộp Leitner). */

/** GET /progress */
export interface ProgressSummary {
  xp: number;
  level: number;
  /** XP trong cấp hiện tại / XP cần để lên cấp */
  levelXp: number;
  nextLevelXp: number;
  streakDays: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  fullName: string;
  className: string;
  xp: number;
  isMe: boolean;
}

/** GET /progress/leaderboard */
export interface Leaderboard {
  scope: 'class' | 'all';
  period: 'week' | 'all';
  /** Học sinh chưa vào lớp nào → đang xem cả trường */
  noClass: boolean;
  total: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

/** Câu hỏi trong sổ tay (có đáp án + lời giải vì học sinh đã được xem lại đề). */
export interface MistakeQuestion {
  id: number;
  examId: number | null;
  type: string;
  content: string;
  choices: { id: number; content: string }[];
  /** null với câu tự luận */
  correctChoiceId: number | null;
  /** 'SHORT' = tự luận ngắn */
  answerType?: 'CHOICE' | 'SHORT';
  /** Đáp án mẫu của câu tự luận */
  acceptedAnswer?: string | null;
  explanation: string | null;
  imageUrl: string | null;
  audioUrl: string | null;
}

export interface MistakeItem {
  questionId: number;
  /** Hộp Leitner 1..5 */
  box: number;
  wrongReviews: number;
  question: MistakeQuestion;
}

/** GET /progress/mistakes */
export interface MistakeNotebook {
  dueCount: number;
  activeCount: number;
  masteredCount: number;
  /** Câu sai thuộc đề chưa cho xem lại — chưa ôn được */
  lockedCount: number;
  /** Số câu ở hộp 1..5 */
  boxes: number[];
  /** epoch ms, lần ôn gần nhất sắp tới (null = không còn câu chờ) */
  nextDueAt: number | null;
  due: MistakeItem[];
}

/** POST /progress/mistakes/{id}/review */
export interface MistakeReviewResult {
  correct: boolean;
  correctChoiceId: number | null;
  acceptedAnswer?: string | null;
  /** Nhận xét của AI (câu tự luận) */
  feedback?: string | null;
  explanation: string | null;
  box: number;
  mastered: boolean;
  nextDueAt: number | null;
  xpGained: number;
}
