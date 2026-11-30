package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.ai.ExamImportService.DraftQuestion;
import com.memestudy.backend.model.ChoiceDto;
import com.memestudy.backend.model.QuestionDto;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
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
        detail.put("settings", ExamSettingsStore.get(examId).toMap());
        detail.put("stats", stats);
        detail.put("results", results);
        detail.put("questions", questions);
        return detail;
    }

    /**
     * Lưu cài đặt đề + tên / thời gian làm bài (bảng exams) trong một transaction. Hạn nộp hiển thị ở trang chủ
     * học sinh (teacher_assignments.deadline) cập nhật theo thời điểm đóng đề nếu có.
     *
     * @return false nếu không có đề
     */
    public static boolean updateExam(int examId, String title, int durationMinutes, ExamSettingsStore.Settings settings)
            throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE exams SET title = ?, duration_minutes = ? WHERE id = ?")) {
                    ps.setString(1, title);
                    ps.setInt(2, durationMinutes);
                    ps.setInt(3, examId);
                    if (ps.executeUpdate() == 0) {
                        conn.rollback();
                        return false;
                    }
                }
                String deadline = ExamSettingsStore.shortLabel(settings.closeAt());
                try (PreparedStatement ps = conn.prepareStatement(deadline == null
                        ? "UPDATE teacher_assignments SET title = ?, duration_minutes = ? WHERE exam_id = ?"
                        : "UPDATE teacher_assignments SET title = ?, duration_minutes = ?, deadline = ? WHERE exam_id = ?")) {
                    ps.setString(1, title);
                    ps.setInt(2, durationMinutes);
                    if (deadline == null) {
                        ps.setInt(3, examId);
                    } else {
                        ps.setString(3, deadline);
                        ps.setInt(4, examId);
                    }
                    ps.executeUpdate();
                }
                ExamSettingsStore.save(conn, settings);
                conn.commit();
                return true;
            } catch (SQLException | RuntimeException e) {
                conn.rollback();
                throw e;
            }
        }
    }

    /**
     * Nhân bản một đề (đề giáo viên hoặc bài của vòng) thành đề giáo viên mới, ĐANG ẨN để giáo viên chỉnh rồi mới
     * mở cho học sinh. Ảnh / audio được sao thành file mới để xoá đề này không ảnh hưởng đề kia.
     *
     * @return id đề mới, hoặc null nếu không có đề gốc
     */
    public static Integer duplicateExam(int examId, int teacherId) throws SQLException {
        Map<String, Object> source = null;
        for (Map<String, Object> e : InMemoryStore.listExams()) {
            if (((Integer) e.get("id")) == examId) {
                source = e;
                break;
            }
        }
        if (source == null) return null;

        List<DraftQuestion> drafts = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            for (QuestionDto q : InMemoryStore.getQuestionsForExam(examId)) {
                DraftQuestion d = new DraftQuestion();
                d.setContent(q.getContent());
                List<String> choices = new ArrayList<>();
                int correct = 0;
                for (int i = 0; i < q.getChoices().size(); i++) {
                    ChoiceDto c = q.getChoices().get(i);
                    choices.add(c.getContent());
                    if (q.getCorrectChoiceId() != null && q.getCorrectChoiceId() == c.getId()) correct = i;
                }
                d.setChoices(choices);
                d.setCorrectIndex(correct);
                d.setExplanation(q.getExplanation());
                d.setImageUrl(copyMedia(conn, q.getImageUrl()));
                d.setAudioUrl(copyMedia(conn, q.getAudioUrl()));
                drafts.add(d);
            }
        }
        String title = (String) source.get("title");
        title = title.length() > 170 ? title.substring(0, 170) : title;
        String deadline = LocalDate.now(ExamSettingsStore.VN).plusDays(7).format(DateTimeFormatter.ofPattern("dd/MM"));
        Map<String, Object> created = InMemoryStore.createTeacherExam(teacherId, (Integer) source.get("roundId"),
                title + " (bản sao)", (Integer) source.get("durationMinutes"), deadline, drafts);
        int newId = (Integer) created.get("examId");

        // Bản sao: đang ẩn, không sao lịch mở/đóng; chính sách phụ thuộc lịch đổi về "ngay sau khi nộp"
        ExamSettingsStore.Settings src = ExamSettingsStore.get(examId);
        String score = ExamSettingsStore.SCORE_AFTER_CLOSE.equals(src.scorePolicy())
                ? ExamSettingsStore.SCORE_IMMEDIATE : src.scorePolicy();
        String review = ExamSettingsStore.REVIEW_AFTER_CLOSE.equals(src.reviewPolicy())
                || ExamSettingsStore.REVIEW_AFTER_TIME.equals(src.reviewPolicy())
                ? ExamSettingsStore.REVIEW_IMMEDIATE : src.reviewPolicy();
        ExamSettingsStore.Settings copy = new ExamSettingsStore.Settings(newId, false, null, null, src.maxAttempts(),
                score, review, null, src.shuffleQuestions(), src.shuffleChoices(), src.allowPractice());
        try (Connection conn = DatabaseManager.getConnection()) {
            ExamSettingsStore.save(conn, copy);
        }
        return newId;
    }

    /** "media:12" → sao file thành dòng mới, trả "media:<id mới>". Giá trị khác (emoji / audio mẫu) giữ nguyên. */
    private static String copyMedia(Connection conn, String ref) throws SQLException {
        Integer id = MediaStore.parseRef(ref);
        if (id == null) return ref;
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO question_media (kind, mime_type, file_name, size_bytes, data, uploaded_by)"
                        + " SELECT kind, mime_type, file_name, size_bytes, data, uploaded_by FROM question_media WHERE id = ?",
                Statement.RETURN_GENERATED_KEYS)) {
            ps.setInt(1, id);
            if (ps.executeUpdate() == 0) return null;
            try (ResultSet keys = ps.getGeneratedKeys()) {
                return keys.next() ? MediaStore.toRef(keys.getInt(1)) : null;
            }
        }
    }

    /**
     * "Cho làm lại": xoá bài làm của học sinh trong đề này (kèm đáp án đã chọn — ON DELETE CASCADE).
     *
     * @return false nếu bài làm không thuộc đề
     */
    public static boolean deleteAttempt(int examId, int attemptId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("DELETE FROM attempts WHERE id = ? AND exam_id = ?")) {
            ps.setInt(1, attemptId);
            ps.setInt(2, examId);
            return ps.executeUpdate() > 0;
        }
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
