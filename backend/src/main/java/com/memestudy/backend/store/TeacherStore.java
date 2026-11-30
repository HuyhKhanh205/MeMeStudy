package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.QuestionDto;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Số liệu cho giao diện giáo viên: tổng quan và kết quả học sinh theo từng đề.
 * Chỉ tính bài làm CHÍNH THỨC (mode = 'exam') của tài khoản học sinh (role = 'USER'), bỏ lượt ôn tập.
 */
public final class TeacherStore {

    private TeacherStore() {
    }

    /** Điều kiện chung: bài chính thức của học sinh. */
    private static final String STUDENT_EXAM_ATTEMPT =
            " a.mode = 'exam' AND a.status = 'SUBMITTED' AND u.role = 'USER' ";

    /**
     * Tổng quan: số học sinh, số đề, số bài nộp, điểm trung bình và các bài nộp gần nhất.
     */
    public static Map<String, Object> overview(int recentLimit) throws SQLException {
        Map<String, Object> result = new LinkedHashMap<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT (SELECT COUNT(*) FROM users WHERE role = 'USER') AS students,"
                            + " (SELECT COUNT(*) FROM exams) AS exams,"
                            + " (SELECT COUNT(*) FROM exams WHERE exam_order = 0) AS teacher_exams,"
                            + " (SELECT COUNT(*) FROM questions) AS questions");
                 ResultSet rs = ps.executeQuery()) {
                rs.next();
                result.put("studentCount", rs.getInt("students"));
                result.put("examCount", rs.getInt("exams"));
                result.put("teacherExamCount", rs.getInt("teacher_exams"));
                result.put("questionCount", rs.getInt("questions"));
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT COUNT(*) AS n, AVG(a.score) AS avg_score FROM attempts a JOIN users u ON u.id = a.user_id WHERE"
                            + STUDENT_EXAM_ATTEMPT);
                 ResultSet rs = ps.executeQuery()) {
                rs.next();
                int n = rs.getInt("n");
                result.put("submissionCount", n);
                result.put("averageScore", n == 0 ? null : Math.round(rs.getDouble("avg_score")));
            }
            List<Map<String, Object>> recent = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT a.id, a.exam_id, a.exam_title, a.round_title, a.exam_order, a.score, a.correct_count,"
                            + " a.total_questions, a.duration_seconds, a.submitted_at, u.id AS uid, u.full_name, u.class_name"
                            + " FROM attempts a JOIN users u ON u.id = a.user_id WHERE" + STUDENT_EXAM_ATTEMPT
                            + " ORDER BY a.id DESC LIMIT ?")) {
                ps.setInt(1, recentLimit);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Map<String, Object> row = resultRow(rs);
                        row.put("examId", rs.getInt("exam_id"));
                        row.put("examTitle", rs.getString("exam_title"));
                        row.put("roundTitle", rs.getString("round_title"));
                        row.put("teacherExam", rs.getInt("exam_order") == 0);
                        recent.add(row);
                    }
                }
            }
            result.put("recentSubmissions", recent);
        }
        return result;
    }

    /**
     * Chi tiết một đề: thông tin đề, câu hỏi (kèm đáp án, ảnh / audio) và bảng điểm học sinh.
     *
     * @return null nếu không có đề
     */
    public static Map<String, Object> examDetail(int examId) throws SQLException {
        Map<String, Object> exam = null;
        for (Map<String, Object> e : InMemoryStore.listExams()) {
            if (((Integer) e.get("id")) == examId) {
                exam = e;
                break;
            }
        }
        if (exam == null) return null;

        // Đúng bộ câu học sinh nhận được khi làm đề (đề mẫu chưa có câu riêng thì dùng câu của bài cùng thứ tự)
        List<QuestionDto> questions = InMemoryStore.getQuestionsForExam(examId);

        List<Map<String, Object>> results = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT a.id, a.score, a.correct_count, a.total_questions, a.duration_seconds, a.submitted_at,"
                             + " u.id AS uid, u.full_name, u.class_name"
                             + " FROM attempts a JOIN users u ON u.id = a.user_id WHERE a.exam_id = ? AND"
                             + STUDENT_EXAM_ATTEMPT + " ORDER BY a.score DESC, a.id ASC")) {
            ps.setInt(1, examId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) results.add(resultRow(rs));
            }
        }

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("submissionCount", results.size());
        if (results.isEmpty()) {
            stats.put("averageScore", null);
            stats.put("highestScore", null);
            stats.put("lowestScore", null);
        } else {
            int sum = 0;
            int hi = Integer.MIN_VALUE;
            int lo = Integer.MAX_VALUE;
            for (Map<String, Object> r : results) {
                int s = (Integer) r.get("score");
                sum += s;
                hi = Math.max(hi, s);
                lo = Math.min(lo, s);
            }
            stats.put("averageScore", Math.round((double) sum / results.size()));
            stats.put("highestScore", hi);
            stats.put("lowestScore", lo);
        }

        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("exam", exam);
        detail.put("stats", stats);
        detail.put("results", results);
        detail.put("questions", questions);
        return detail;
    }

    private static Map<String, Object> resultRow(ResultSet rs) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("attemptId", rs.getInt("id"));
        row.put("studentId", rs.getInt("uid"));
        row.put("studentName", rs.getString("full_name"));
        row.put("className", rs.getString("class_name"));
        row.put("score", rs.getInt("score"));
        row.put("correctCount", rs.getInt("correct_count"));
        row.put("totalQuestions", rs.getInt("total_questions"));
        int duration = rs.getInt("duration_seconds");
        row.put("durationSeconds", rs.wasNull() ? null : duration);
        row.put("submittedAt", rs.getString("submitted_at"));
        return row;
    }
}
