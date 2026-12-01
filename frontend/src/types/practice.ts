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
  /** Chủ đề từ vựng / thì (nếu luyện theo mục con) */
  sub?: string;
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

/** Một chủ đề từ vựng / một thì ngữ pháp (GET /practice/catalog). */
export interface PracticeSub {
  key: string;
  title: string;
  description: string;
  /** Số câu đã có trong kho (0 = lần đầu, Cú AI sẽ soạn) */
  available: number;
}

export interface PracticeCatalog {
  vocab: PracticeSub[];
  grammar: PracticeSub[];
  aiAvailable: boolean;
}

/** POST /practice/{id}/finish */
export interface PracticeSummary {
  topic: PracticeTopic;
  total: number;
  answered: number;
  correct: number;
  xpGained: number;
}
