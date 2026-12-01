/** Chức năng quản trị viên: tài khoản, đợt thi / vòng thi, thống kê, nhật ký. */
import type { Role } from './auth';

export type AccountStatus = 'ACTIVE' | 'PENDING' | 'LOCKED';

export interface AdminUserRow {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  status: AccountStatus;
  className: string;
  createdAt: number | null;
  submissionCount: number;
  classCount: number;
  examCount: number;
}

export interface AdminUserPage {
  total: number;
  page: number;
  pageSize: number;
  pendingCount: number;
  users: AdminUserRow[];
}

export interface AdminUserDetail extends AdminUserRow {
  classes: { id: number; name: string; relation: 'MEMBER' | 'TEACHER' }[];
  recentAttempts: {
    attemptId: number;
    examId: number;
    examTitle: string;
    score: number;
    mode: string;
    submittedAt: string;
  }[];
  exams: { examId: number; title: string }[];
}

export interface AdminUserQuery {
  role?: Role;
  status?: AccountStatus;
  q?: string;
  page?: number;
}

export interface AdminRound {
  id: number;
  seasonId: string;
  order: number;
  roundNumber: string;
  title: string;
  description: string | null;
  durationMinutes: number;
  /** Quản trị viên tạm khoá với mọi học sinh */
  locked: boolean;
  exams: { id: number; order: number; title: string; questionCount: number }[];
}

export interface AdminSeason {
  id: string;
  name: string;
  /** ACTIVE (đang diễn ra) | ARCHIVED | UPCOMING */
  status: string;
  startDate: string;
  endDate: string;
  description: string | null;
  rounds: AdminRound[];
}

export interface CreateSeasonRequest {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  description?: string;
  /** Nhân bản vòng + bài (kèm câu hỏi) từ đợt này */
  copyFrom?: string;
}

export interface UpdateRoundRequest {
  title: string;
  description: string;
  durationMinutes: number;
  locked: boolean;
}

export interface AdminStats {
  usersByRole: Record<Role, number>;
  pendingTeachers: number;
  lockedUsers: number;
  newUsers7d: number;
  activeStudents7d: number;
  exams: { round: number; teacher: number };
  classes: number;
  submissionsTotal: number;
  submissionsPerDay: { day: string; count: number }[];
  topTeachers: { name: string; count: number }[];
  topClasses: { name: string; count: number }[];
  aiUsageTotals14d: Record<string, number>;
  aiUsagePerDay: { day: string; kind: string; count: number }[];
}

export interface AuditEntry {
  id: number;
  actorId: number | null;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  detail: string | null;
  createdAt: number;
}
