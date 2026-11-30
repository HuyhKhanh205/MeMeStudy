import { ApiError } from '../types/api';
import type { ClassDetail, ClassSummary, CreatedStudent, MyClass } from '../types';
import { config } from '../utils/config';
import { http } from './http';

const MOCK_MESSAGE = 'Chế độ mock chưa hỗ trợ lớp học — hãy chạy với backend thật.';

/** Lớp học (giáo viên quản lý lớp, học sinh vào lớp bằng mã). Cần backend + MariaDB. */
export const classService = {
  // ---- Giáo viên
  async list(): Promise<ClassSummary[]> {
    if (config.useMock) return [];
    return http.get<ClassSummary[]>('/classes');
  },

  async detail(id: number): Promise<ClassDetail> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.get<ClassDetail>(`/classes/${id}`);
  },

  async create(name: string): Promise<ClassDetail> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<ClassDetail>('/classes', { name });
  },

  async rename(id: number, name: string): Promise<ClassDetail> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.put<ClassDetail>(`/classes/${id}`, { name });
  },

  async remove(id: number): Promise<void> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    await http.delete(`/classes/${id}`);
  },

  async regenerateCode(id: number): Promise<{ code: string }> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<{ code: string }>(`/classes/${id}/code`);
  },

  async removeMember(id: number, userId: number): Promise<ClassDetail> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.delete<ClassDetail>(`/classes/${id}/members/${userId}`);
  },

  async createStudents(id: number, names: string[]): Promise<CreatedStudent[]> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<CreatedStudent[]>(`/classes/${id}/students`, { names });
  },

  // ---- Giao đề cho lớp
  async examClasses(examId: number): Promise<number[]> {
    if (config.useMock) return [];
    return (await http.get<{ classIds: number[] }>(`/exams/${examId}/classes`)).classIds;
  },

  async setExamClasses(examId: number, classIds: number[]): Promise<number[]> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return (await http.put<{ classIds: number[] }>(`/exams/${examId}/classes`, { classIds }))
      .classIds;
  },

  // ---- Học sinh
  async mine(): Promise<MyClass[]> {
    if (config.useMock) return [];
    return http.get<MyClass[]>('/classes/mine');
  },

  async join(code: string): Promise<MyClass> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.post<MyClass>('/classes/join', { code });
  },

  async leave(id: number): Promise<MyClass[]> {
    if (config.useMock) throw new ApiError(MOCK_MESSAGE, 400);
    return http.delete<MyClass[]>(`/classes/mine/${id}`);
  },
};
