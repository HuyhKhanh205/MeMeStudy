/** Ôn tập nhanh / luyện theo chủ đề. */

export type PracticeTopic = 'vocab' | 'grammar' | 'listening' | 'image' | 'short' | 'mixed';

export interface PracticeQuestion {
  id: number;
  examId: number | null;
  type: string;
  /** 'SHORT' = tự luận ngắn (không có lựa chọn) */
  answerType: 'CHOICE' | 'SHORT';
  content: string;
  choices: { id: number; content: string }[];
  imageUrl: string | null;
  audioUrl: string | null;
}

/** POST /practice/start */
export interface PracticeSession {
  /** null khi chưa có câu nào phù hợp */
  sessionId: string | null;
  topic: PracticeTopic;
  title: string;
  /** Số câu luyện được của chủ đề */
  available: number;
  questions: PracticeQuestion[];
}

/** POST /practice/{id}/answer */
export interface PracticeAnswerResult {
  correct: boolean;
  correctChoiceId: number | null;
  /** Đáp án mẫu của câu tự luận */
  acceptedAnswer: string | null;
  explanation: string | null;
  /** Nhận xét của AI (câu tự luận) */
  feedback: string | null;
}

/** POST /practice/{id}/finish */
export interface PracticeSummary {
  topic: PracticeTopic;
  total: number;
  answered: number;
  correct: number;
  xpGained: number;
}
