import type { NavigatorScreenParams } from '@react-navigation/native';
import type { AttemptResult, PracticeTopic } from '../types';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type UserTabParamList = {
  Home: undefined;
  RoundList: undefined;
  History: undefined;
  Profile: undefined;
};

/** Stack của user: tab chính + các màn làm bài đè lên tab. */
export type UserStackParamList = {
  Tabs: NavigatorScreenParams<UserTabParamList>;
  Exam: { roundId: number; roundTitle: string };
  /** durationSeconds: thời gian làm bài tính ở client (chip đồng hồ ở màn kết quả). */
  Result: { result: AttemptResult; durationSeconds?: number };
  /** Sổ tay lỗi sai (ôn theo hộp Leitner) */
  Mistakes: undefined;
  Leaderboard: undefined;
  /** Ôn tập nhanh (mixed) / luyện theo chủ đề */
  Practice: { topic: PracticeTopic };
};

/** Giao diện giáo viên / quản trị: 5 tab dưới. */
export type TeacherTabParamList = {
  Overview: undefined;
  Exams: undefined;
  Classes: undefined;
  Questions: undefined;
  Account: undefined;
};

/** Stack của giáo viên: các tab + màn soạn đề, chi tiết đề mở đè lên tab. */
export type TeacherStackParamList = {
  Tabs: NavigatorScreenParams<TeacherTabParamList>;
  ExamImport: undefined;
  ExamDetail: { examId: number; title?: string };
  ExamSettings: { examId: number };
  ExamEdit: { examId: number };
  ClassDetail: { classId: number; name?: string };
};
