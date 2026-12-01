package com.memestudy.backend.store;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.AttemptDto;
import com.memestudy.backend.model.QuestionDto;
import com.memestudy.backend.model.SubmitRequestDto;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Lượt thi ĐANG LÀM (chưa nộp) lưu trong database, kèm bản nháp đáp án:
 * <ul>
 *   <li>học sinh bấm thoát giữa chừng rồi vào lại trong thời gian làm bài → tiếp tục đúng lượt cũ
 *       (giờ hết hạn giữ nguyên, đáp án đã chọn còn nguyên);</li>
 *   <li>máy chủ khởi động lại (vd. Render ngủ sau 15 phút không có truy cập) không làm mất lượt đang làm;</li>
 *   <li>hết giờ mà học sinh không quay lại → bài tự nộp với các câu đã lưu ({@link AttemptGrading#finalizeExpired}).</li>
 * </ul>
 */
public final class ActiveAttemptStore {

    /** Sau giờ hết hạn vẫn nhận nộp / tiếp tục thêm chừng này (bù độ trễ mạng, app tự nộp khi hết giờ). */
    public static final long GRACE_MS = 120_000;

    private static final ObjectMapper JSON = new ObjectMapper();

    public static final String DDL = "CREATE TABLE IF NOT EXISTS active_attempts ( "
            + "  id INT AUTO_INCREMENT PRIMARY KEY, "
            + "  user_id INT NOT NULL, "
            + "  season_id VARCHAR(20) DEFAULT NULL, "
            + "  round_id INT NOT NULL, "
            + "  exam_id INT NOT NULL, "
            + "  exam_order INT NOT NULL DEFAULT 0, "
            + "  round_title VARCHAR(255) DEFAULT NULL, "
            + "  exam_title VARCHAR(255) DEFAULT NULL, "
            + "  mode VARCHAR(10) NOT NULL DEFAULT 'exam', "
            + "  started_at BIGINT NOT NULL, "
            + "  expires_at BIGINT NOT NULL, "
            + "  draft MEDIUMTEXT DEFAULT NULL, "
            + "  leave_count INT NOT NULL DEFAULT 0, "
            + "  KEY idx_active_user_exam (user_id, exam_id), "
            + "  CONSTRAINT fk_active_attempt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE "
            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

    /** Bản nháp: đáp án đã chọn / đã gõ + số lần rời bài. */
    public record Draft(List<SubmitRequestDto.AnswerItem> answers, int leaveCount) {
    }

    private ActiveAttemptStore() {
    }

    private static final String COLS =
            "id, user_id, season_id, round_id, exam_id, exam_order, round_title, exam_title, mode, started_at, expires_at";

    /** Lưu lượt mới, trả id (AUTO_INCREMENT — không trùng sau khi máy chủ khởi động lại). */
    public static int insert(AttemptDto a, long startedMs, long expiresMs) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "INSERT INTO active_attempts (user_id, season_id, round_id, exam_id, exam_order, round_title, exam_title, "
                             + "mode, started_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                     Statement.RETURN_GENERATED_KEYS)) {
            ps.setInt(1, a.getUserId());
            ps.setString(2, a.getSeasonId());
            ps.setInt(3, a.getRoundId());
            ps.setInt(4, a.getExamId());
            ps.setInt(5, a.getExamOrder());
            ps.setString(6, a.getRoundTitle());
            ps.setString(7, a.getExamTitle());
            ps.setString(8, a.getMode());
            ps.setLong(9, startedMs);
            ps.setLong(10, expiresMs);
            ps.executeUpdate();
            try (ResultSet keys = ps.getGeneratedKeys()) {
                if (keys.next()) return keys.getInt(1);
            }
        }
        throw new SQLException("Không lấy được id lượt thi mới.");
    }

    /** Lượt đang làm (còn trong giờ + thời gian bù) của học sinh cho đề này, cùng chế độ; null nếu không có. */
    public static AttemptDto findOpen(int userId, int examId, String mode, long now) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT " + COLS + " FROM active_attempts "
                     + "WHERE user_id = ? AND exam_id = ? AND mode = ? AND expires_at + ? > ? ORDER BY id DESC LIMIT 1")) {
            ps.setInt(1, userId);
            ps.setInt(2, examId);
            ps.setString(3, mode);
            ps.setLong(4, GRACE_MS);
            ps.setLong(5, now);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? map(rs) : null;
            }
        }
    }

    /** Đọc một lượt theo id (vd. sau khi máy chủ khởi động lại, bộ nhớ không còn lượt này). */
    public static AttemptDto find(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT " + COLS + " FROM active_attempts WHERE id = ?")) {
            ps.setInt(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? map(rs) : null;
            }
        }
    }

    /** Id các lượt đã quá giờ (kể cả thời gian bù) mà chưa nộp của học sinh. */
    public static List<Integer> expiredIds(int userId, long now) throws SQLException {
        List<Integer> out = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT id FROM active_attempts WHERE user_id = ? AND expires_at + ? <= ? ORDER BY id")) {
            ps.setInt(1, userId);
            ps.setLong(2, GRACE_MS);
            ps.setLong(3, now);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) out.add(rs.getInt(1));
            }
        }
        return out;
    }

    public static void saveDraft(int id, List<SubmitRequestDto.AnswerItem> answers, int leaveCount) throws SQLException {
        String json;
        try {
            json = JSON.writeValueAsString(answers == null ? List.of() : answers);
        } catch (Exception e) {
            throw new SQLException("Không ghi được bản nháp: " + e.getMessage());
        }
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "UPDATE active_attempts SET draft = ?, leave_count = GREATEST(leave_count, ?) WHERE id = ?")) {
            ps.setString(1, json);
            ps.setInt(2, Math.max(0, Math.min(999, leaveCount)));
            ps.setInt(3, id);
            ps.executeUpdate();
        }
    }

    /** Bản nháp đã lưu (chưa có thì danh sách rỗng). */
    public static Draft draft(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT draft, leave_count FROM active_attempts WHERE id = ?")) {
            ps.setInt(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) return new Draft(List.of(), 0);
                String json = rs.getString("draft");
                List<SubmitRequestDto.AnswerItem> answers = List.of();
                if (json != null && !json.isBlank()) {
                    try {
                        answers = JSON.readValue(json, new TypeReference<List<SubmitRequestDto.AnswerItem>>() { });
                    } catch (Exception ignored) {
                        // bản nháp hỏng → coi như chưa chọn câu nào
                    }
                }
                return new Draft(answers, rs.getInt("leave_count"));
            }
        }
    }

    public static void delete(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("DELETE FROM active_attempts WHERE id = ?")) {
            ps.setInt(1, id);
            ps.executeUpdate();
        }
    }

    private static AttemptDto map(ResultSet rs) throws SQLException {
        int examId = rs.getInt("exam_id");
        List<QuestionDto> safe = new ArrayList<>();
        for (QuestionDto q : InMemoryStore.getQuestionsForExam(examId)) safe.add(q.withoutAnswer());
        AttemptDto a = new AttemptDto(
                rs.getInt("id"),
                rs.getInt("user_id"),
                rs.getString("season_id"),
                rs.getInt("round_id"),
                examId,
                rs.getInt("exam_order"),
                rs.getString("round_title"),
                rs.getString("exam_title"),
                "IN_PROGRESS",
                Instant.ofEpochMilli(rs.getLong("started_at")).toString(),
                Instant.ofEpochMilli(rs.getLong("expires_at")).toString(),
                safe);
        a.setMode(rs.getString("mode"));
        return a;
    }
}
