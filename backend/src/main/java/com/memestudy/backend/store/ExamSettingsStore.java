package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * Cài đặt của từng đề (bảng exam_settings) và các luật áp dụng cho học sinh.
 *
 * <p>Đề chưa có dòng cài đặt dùng {@link Settings#defaults(int)} — giữ nguyên cách hoạt động trước đây:
 * luôn hiện, không giới hạn giờ, làm 1 lần, xem điểm và xem lại ngay sau khi nộp, cho ôn tập.
 *
 * <p>Thời điểm lưu dạng epoch milliseconds (không lệ thuộc múi giờ của MariaDB / máy chủ); chuỗi hiển thị
 * cho người Việt dùng múi giờ Asia/Ho_Chi_Minh.
 */
public final class ExamSettingsStore {

    public static final String SCORE_IMMEDIATE = "IMMEDIATE";
    public static final String SCORE_AFTER_CLOSE = "AFTER_CLOSE";
    public static final String SCORE_HIDDEN = "HIDDEN";
    public static final Set<String> SCORE_POLICIES = Set.of(SCORE_IMMEDIATE, SCORE_AFTER_CLOSE, SCORE_HIDDEN);

    public static final String REVIEW_IMMEDIATE = "IMMEDIATE";
    public static final String REVIEW_AFTER_CLOSE = "AFTER_CLOSE";
    public static final String REVIEW_AFTER_TIME = "AFTER_TIME";
    public static final String REVIEW_NEVER = "NEVER";
    public static final Set<String> REVIEW_POLICIES =
            Set.of(REVIEW_IMMEDIATE, REVIEW_AFTER_CLOSE, REVIEW_AFTER_TIME, REVIEW_NEVER);

    public static final int MAX_ATTEMPTS_LIMIT = 10;

    public static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter LABEL = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(VN);
    private static final DateTimeFormatter SHORT = DateTimeFormatter.ofPattern("dd/MM HH:mm").withZone(VN);

    private ExamSettingsStore() {
    }

    /** Cài đặt một đề. openAt / closeAt / reviewAt: epoch ms hoặc null (không đặt). */
    public record Settings(
            int examId,
            boolean visible,
            Long openAt,
            Long closeAt,
            int maxAttempts,
            String scorePolicy,
            String reviewPolicy,
            Long reviewAt,
            boolean shuffleQuestions,
            boolean shuffleChoices,
            boolean allowPractice,
            boolean preventScreenshot,
            int maxLeaves) {

        public static Settings defaults(int examId) {
            return new Settings(examId, true, null, null, 1, SCORE_IMMEDIATE, REVIEW_IMMEDIATE, null, false, false, true,
                    false, 0);
        }

        /** Đề đang cho làm bài chính thức: đang hiện và trong khung giờ mở. */
        public boolean openNow(long now) {
            return visible && (openAt == null || now >= openAt) && (closeAt == null || now < closeAt);
        }

        /** Thời điểm học sinh được xem điểm (0 = ngay khi nộp), null = không bao giờ. */
        public Long scoreAvailableAt() {
            return switch (scorePolicy) {
                case SCORE_AFTER_CLOSE -> closeAt;
                case SCORE_HIDDEN -> null;
                default -> 0L;
            };
        }

        /** Thời điểm được xem lại bài (đáp án, lời giải) — không sớm hơn lúc được xem điểm. null = không bao giờ. */
        public Long reviewAvailableAt() {
            Long score = scoreAvailableAt();
            Long review = switch (reviewPolicy) {
                case REVIEW_AFTER_CLOSE -> closeAt;
                case REVIEW_AFTER_TIME -> reviewAt;
                case REVIEW_NEVER -> null;
                default -> 0L;
            };
            if (score == null || review == null) return null;
            return Math.max(score, review);
        }

        public boolean scoreVisible(long now) {
            Long at = scoreAvailableAt();
            return at != null && now >= at;
        }

        public boolean reviewVisible(long now) {
            Long at = reviewAvailableAt();
            return at != null && now >= at;
        }

        /** Dạng JSON cho giáo viên / app (thời điểm dạng ISO, kèm nhãn giờ Việt Nam). */
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("visible", visible);
            m.put("openAt", iso(openAt));
            m.put("closeAt", iso(closeAt));
            m.put("maxAttempts", maxAttempts);
            m.put("scorePolicy", scorePolicy);
            m.put("reviewPolicy", reviewPolicy);
            m.put("reviewAt", iso(reviewAt));
            m.put("shuffleQuestions", shuffleQuestions);
            m.put("shuffleChoices", shuffleChoices);
            m.put("allowPractice", allowPractice);
            m.put("preventScreenshot", preventScreenshot);
            m.put("maxLeaves", maxLeaves);
            return m;
        }

        /** Trạng thái hiện tại: HIDDEN / SCHEDULED (chưa tới giờ mở) / OPEN / CLOSED. */
        public String status(long now) {
            if (!visible) return "HIDDEN";
            if (openAt != null && now < openAt) return "SCHEDULED";
            if (closeAt != null && now >= closeAt) return "CLOSED";
            return "OPEN";
        }
    }

    public static String iso(Long epochMs) {
        return epochMs == null ? null : Instant.ofEpochMilli(epochMs).toString();
    }

    /** "08:00 01/12/2026" theo giờ Việt Nam. */
    public static String label(Long epochMs) {
        return epochMs == null ? null : LABEL.format(Instant.ofEpochMilli(epochMs));
    }

    /** "01/12 08:00" — nhãn hạn nộp ngắn gọn cho thẻ đề ở trang chủ học sinh. */
    public static String shortLabel(Long epochMs) {
        return epochMs == null ? null : SHORT.format(Instant.ofEpochMilli(epochMs));
    }

    /** Cài đặt của mọi đề có dòng trong bảng (đề không có trong map → dùng mặc định). */
    public static Map<Integer, Settings> all() {
        Map<Integer, Settings> map = new HashMap<>();
        if (!DatabaseManager.isMariaDbAvailable()) return map;
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT * FROM exam_settings");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                Settings s = read(rs);
                map.put(s.examId(), s);
            }
        } catch (Exception e) {
            System.err.println("[MariaDB] exam_settings read error: " + e.getMessage());
            DatabaseManager.failIfProduction(e);
        }
        return map;
    }

    public static Settings get(int examId) {
        if (!DatabaseManager.isMariaDbAvailable()) return Settings.defaults(examId);
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT * FROM exam_settings WHERE exam_id = ?")) {
            ps.setInt(1, examId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? read(rs) : Settings.defaults(examId);
            }
        } catch (Exception e) {
            System.err.println("[MariaDB] exam_settings get error: " + e.getMessage());
            DatabaseManager.failIfProduction(e);
            return Settings.defaults(examId);
        }
    }

    public static Settings of(Map<Integer, Settings> all, int examId) {
        Settings s = all.get(examId);
        return s != null ? s : Settings.defaults(examId);
    }

    /** Lưu (thêm hoặc ghi đè) trong connection / transaction của nơi gọi. */
    public static void save(Connection conn, Settings s) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO exam_settings (exam_id, visible, open_at, close_at, max_attempts, score_policy, review_policy, review_at,"
                        + " shuffle_questions, shuffle_choices, allow_practice, prevent_screenshot, max_leaves)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                        + " ON DUPLICATE KEY UPDATE visible = VALUES(visible), open_at = VALUES(open_at), close_at = VALUES(close_at),"
                        + " max_attempts = VALUES(max_attempts), score_policy = VALUES(score_policy), review_policy = VALUES(review_policy),"
                        + " review_at = VALUES(review_at), shuffle_questions = VALUES(shuffle_questions),"
                        + " shuffle_choices = VALUES(shuffle_choices), allow_practice = VALUES(allow_practice),"
                        + " prevent_screenshot = VALUES(prevent_screenshot), max_leaves = VALUES(max_leaves)")) {
            ps.setInt(1, s.examId());
            ps.setBoolean(2, s.visible());
            setLong(ps, 3, s.openAt());
            setLong(ps, 4, s.closeAt());
            ps.setInt(5, s.maxAttempts());
            ps.setString(6, s.scorePolicy());
            ps.setString(7, s.reviewPolicy());
            setLong(ps, 8, s.reviewAt());
            ps.setBoolean(9, s.shuffleQuestions());
            ps.setBoolean(10, s.shuffleChoices());
            ps.setBoolean(11, s.allowPractice());
            ps.setBoolean(12, s.preventScreenshot());
            ps.setInt(13, s.maxLeaves());
            ps.executeUpdate();
        }
    }

    private static void setLong(PreparedStatement ps, int i, Long v) throws SQLException {
        if (v == null) ps.setNull(i, Types.BIGINT);
        else ps.setLong(i, v);
    }

    private static Long getLong(ResultSet rs, String col) throws SQLException {
        long v = rs.getLong(col);
        return rs.wasNull() ? null : v;
    }

    private static Settings read(ResultSet rs) throws SQLException {
        String score = rs.getString("score_policy");
        String review = rs.getString("review_policy");
        return new Settings(
                rs.getInt("exam_id"),
                rs.getBoolean("visible"),
                getLong(rs, "open_at"),
                getLong(rs, "close_at"),
                Math.max(1, rs.getInt("max_attempts")),
                SCORE_POLICIES.contains(score) ? score : SCORE_IMMEDIATE,
                REVIEW_POLICIES.contains(review) ? review : REVIEW_IMMEDIATE,
                getLong(rs, "review_at"),
                rs.getBoolean("shuffle_questions"),
                rs.getBoolean("shuffle_choices"),
                rs.getBoolean("allow_practice"),
                rs.getBoolean("prevent_screenshot"),
                Math.max(0, rs.getInt("max_leaves")));
    }

    /** Cột thêm sau (database đã có bảng exam_settings từ trước). */
    public static final String[] MIGRATIONS = {
        "ALTER TABLE exam_settings ADD COLUMN IF NOT EXISTS prevent_screenshot BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE exam_settings ADD COLUMN IF NOT EXISTS max_leaves INT NOT NULL DEFAULT 0",
        // Bài làm: giây nộp trễ (máy chủ tự tính), số lần rời ứng dụng, nhận xét của giáo viên
        "ALTER TABLE attempts ADD COLUMN IF NOT EXISTS late_seconds INT NOT NULL DEFAULT 0",
        "ALTER TABLE attempts ADD COLUMN IF NOT EXISTS leave_count INT NOT NULL DEFAULT 0",
        "ALTER TABLE attempts ADD COLUMN IF NOT EXISTS teacher_comment VARCHAR(1000) DEFAULT NULL",
        // Lời đọc bằng giọng máy lưu dạng "tts:<nội dung>" trong audio_url → cần dài hơn 255 ký tự
        "ALTER TABLE questions MODIFY audio_url VARCHAR(1000) DEFAULT NULL",
        // Tự luận ngắn (AI chấm theo nghĩa): kiểu trả lời + đáp án mẫu; bài làm lưu chữ học sinh gõ + nhận xét
        "ALTER TABLE questions ADD COLUMN IF NOT EXISTS answer_type VARCHAR(10) NOT NULL DEFAULT 'CHOICE'",
        "ALTER TABLE questions ADD COLUMN IF NOT EXISTS answer_text VARCHAR(1000) DEFAULT NULL",
        "ALTER TABLE attempt_answers ADD COLUMN IF NOT EXISTS answer_text VARCHAR(500) DEFAULT NULL",
        "ALTER TABLE attempt_answers ADD COLUMN IF NOT EXISTS feedback VARCHAR(500) DEFAULT NULL",
        // Trạng thái tài khoản: ACTIVE | PENDING (giáo viên chờ duyệt) | LOCKED
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'",
        // Quản trị viên khoá vòng với mọi học sinh (cột is_open bị cập nhật tự động theo tiến độ nên không dùng được)
        "ALTER TABLE rounds ADD COLUMN IF NOT EXISTS admin_locked BOOLEAN NOT NULL DEFAULT FALSE",
    };

    /** DDL dùng cho script SQL và tự tạo bảng ở database cũ. */
    public static final String DDL = "CREATE TABLE IF NOT EXISTS exam_settings ("
            + " exam_id INT PRIMARY KEY,"
            + " visible BOOLEAN NOT NULL DEFAULT TRUE,"
            + " open_at BIGINT DEFAULT NULL,"
            + " close_at BIGINT DEFAULT NULL,"
            + " max_attempts INT NOT NULL DEFAULT 1,"
            + " score_policy VARCHAR(20) NOT NULL DEFAULT 'IMMEDIATE',"
            + " review_policy VARCHAR(20) NOT NULL DEFAULT 'IMMEDIATE',"
            + " review_at BIGINT DEFAULT NULL,"
            + " shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,"
            + " shuffle_choices BOOLEAN NOT NULL DEFAULT FALSE,"
            + " allow_practice BOOLEAN NOT NULL DEFAULT TRUE,"
            + " prevent_screenshot BOOLEAN NOT NULL DEFAULT FALSE,"
            + " max_leaves INT NOT NULL DEFAULT 0,"
            + " updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,"
            + " CONSTRAINT fk_settings_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE"
            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
}
