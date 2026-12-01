/** Soạn đề (giáo viên): Gemini đọc file hoặc soạn tay → bản nháp (kèm ảnh / audio) → tạo bài kiểm tra. */

/** File gửi lên backend dưới dạng base64 (POST /exams/import). */
export interface ExamImportRequest {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

/** POST /exams/generate — Gemini soạn đề theo chủ đề. */
export interface GenerateExamRequest {
  topic: string;
  count: number;
  level?: string;
  /** Có thêm câu nghe (máy đọc bằng giọng tiếng Anh) */
  listening?: boolean;
  notes?: string;
}

/** Một câu hỏi trong bản nháp. `answerFromDocument = false` nghĩa là Gemini tự giải — cần kiểm tra. */
export interface DraftQuestion {
  content: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
  answerFromDocument?: boolean;
  /** Ảnh minh hoạ: "media:<id>" (đã tải lên backend) hoặc data URL ở chế độ mock. */
  imageUrl?: string | null;
  /** Đoạn nghe: "media:<id>" hoặc data URL ở chế độ mock. Có audio thì câu thành dạng NGHE. */
  audioUrl?: string | null;
  /** 'CHOICE' (trắc nghiệm, mặc định) | 'SHORT' (tự luận ngắn: học sinh gõ, AI chấm theo nghĩa) */
  answerType?: AnswerType;
  /** Đáp án mẫu của câu tự luận — mỗi dòng một cách trả lời được chấp nhận */
  answerText?: string | null;
}

export type AnswerType = 'CHOICE' | 'SHORT';

/** POST /media — giáo viên tải ảnh / audio cho câu hỏi. */
export interface MediaUploadRequest {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export interface UploadedMedia {
  /** Giá trị gắn vào câu hỏi: "media:<id>" (hoặc data URL ở chế độ mock). */
  url: string;
  kind: 'IMAGE' | 'AUDIO';
  mimeType: string;
  size: number;
}

export interface ExamDraft {
  title: string;
  questions: DraftQuestion[];
  warnings: string[];
  provider?: 'gemini' | 'mock';
}

/** POST /exams */
export interface CreateExamRequest {
  roundId: number;
  title: string;
  durationMinutes: number;
  deadline?: string;
  questions: DraftQuestion[];
}

export interface CreatedExam {
  examId: number;
  assignmentId: number;
  roundId: number;
  title: string;
  questionCount: number;
  durationMinutes: number;
  deadline: string;
}

/** GET /exams — `source = 'TEACHER'` là đề giáo viên tải lên (xoá được). */
export interface ExamSummary {
  id: number;
  roundId: number;
  roundTitle: string;
  order: number;
  title: string;
  questionCount: number;
  durationMinutes: number;
  deadline?: string | null;
  source: 'ROUND' | 'TEACHER';
  /** Số bài nộp chính thức của học sinh và điểm trung bình (null = chưa ai nộp). */
  submissionCount?: number;
  averageScore?: number | null;
  /** Cài đặt + trạng thái lúc này (HIDDEN / SCHEDULED / OPEN / CLOSED). */
  settings?: import('./teacher').ExamSettings;
  status?: import('./teacher').ExamStatus;
  /** Người tạo (đề giáo viên) và quyền sửa của người đang xem: giáo viên chỉ sửa đề mình tạo */
  ownerId?: number | null;
  ownerName?: string | null;
  canManage?: boolean;
}
