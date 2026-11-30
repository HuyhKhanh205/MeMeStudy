/** Lớp học: giáo viên tạo lớp (mã tham gia 6 ký tự), học sinh vào lớp bằng mã, giao đề cho lớp. */

/** GET /classes — một lớp trong danh sách của giáo viên. */
export interface ClassSummary {
  id: number;
  name: string;
  /** Mã tham gia, vd "5BHPLB" */
  code: string;
  teacherName: string;
  /** epoch ms */
  createdAt: number | null;
  memberCount: number;
  examCount: number;
}

export interface ClassMember {
  userId: number;
  fullName: string;
  username: string;
  joinedAt: number | null;
  /** Số bài nộp chính thức và điểm trung bình (null = chưa làm bài nào) */
  submissionCount: number;
  averageScore: number | null;
}

/** GET /classes/{id} */
export interface ClassDetail extends ClassSummary {
  members: ClassMember[];
  exams: { examId: number; title: string }[];
}

/** POST /classes/{id}/students — tài khoản vừa tạo (mật khẩu chỉ trả về một lần). */
export interface CreatedStudent {
  userId: number;
  fullName: string;
  username: string;
  password: string;
}

/** GET /classes/mine — lớp của học sinh. */
export interface MyClass {
  id: number;
  name: string;
  teacherName: string;
  memberCount: number;
  joinedAt: number | null;
}
