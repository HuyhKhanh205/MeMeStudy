import { ApiError } from '../types/api';
import type {
  ExamSettings,
  AccountStatus,
  AdminSeason,
  AdminStats,
  AdminUserDetail,
  AdminUserPage,
  AdminUserQuery,
  AuditEntry,
  CreateSeasonRequest,
  Role,
  UpdateRoundRequest,
} from '../types';
import { config } from '../utils/config';
import { http } from './http';

const MOCK_MESSAGE = 'Chức năng quản trị cần backend thật (chế độ mock chưa hỗ trợ).';

function guard() {
  if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
}

/** Chức năng chỉ dành cho quản trị viên (/admin). */
export const adminService = {
  async stats(): Promise<AdminStats> {
    guard();
    return http.get<AdminStats>('/admin/stats');
  },

  async users(query: AdminUserQuery): Promise<AdminUserPage> {
    guard();
    return http.get<AdminUserPage>('/admin/users', { params: query });
  },

  async user(id: number): Promise<AdminUserDetail> {
    guard();
    return http.get<AdminUserDetail>(`/admin/users/${id}`);
  },

  async createUser(body: {
    fullName: string;
    username: string;
    role: Role;
  }): Promise<{ user: AdminUserDetail; password: string }> {
    guard();
    return http.post('/admin/users', body);
  },

  async setStatus(id: number, status: AccountStatus): Promise<AdminUserDetail> {
    guard();
    return http.put<AdminUserDetail>(`/admin/users/${id}/status`, { status });
  },

  async setRole(id: number, role: Role): Promise<AdminUserDetail> {
    guard();
    return http.put<AdminUserDetail>(`/admin/users/${id}/role`, { role });
  },

  async resetPassword(id: number): Promise<{ password: string }> {
    guard();
    return http.post<{ password: string }>(`/admin/users/${id}/reset-password`);
  },

  async seasons(): Promise<AdminSeason[]> {
    guard();
    return http.get<AdminSeason[]>('/admin/seasons');
  },

  async createSeason(body: CreateSeasonRequest): Promise<AdminSeason[]> {
    guard();
    // Nhân bản cả vòng + câu hỏi có thể mất vài giây
    return http.post<AdminSeason[]>('/admin/seasons', body, { timeout: 30_000 });
  },

  async activateSeason(id: string): Promise<AdminSeason[]> {
    guard();
    return http.post<AdminSeason[]>(`/admin/seasons/${id}/activate`);
  },

  async updateRound(id: number, body: UpdateRoundRequest): Promise<AdminSeason[]> {
    guard();
    return http.put<AdminSeason[]>(`/admin/rounds/${id}`, body);
  },

  /** Áp dụng một bộ cài đặt cho mọi bài của vòng (tên, thời gian từng bài giữ nguyên). */
  async updateRoundSettings(id: number, body: ExamSettings): Promise<{ updated: number }> {
    guard();
    return http.put<{ updated: number }>(`/admin/rounds/${id}/settings`, body);
  },

  async audit(params: { action?: string; before?: number; limit?: number }): Promise<AuditEntry[]> {
    guard();
    return http.get<AuditEntry[]>('/admin/audit', { params });
  },
};
