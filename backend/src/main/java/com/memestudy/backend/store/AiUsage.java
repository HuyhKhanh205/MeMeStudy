package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import java.sql.Connection;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.time.LocalDate;

/**
 * Đếm số lượt gọi AI theo ngày và loại (giải thích, đọc đề, soạn đề, chấm tự luận, soạn câu luyện tập)
 * để quản trị viên theo dõi mức dùng / hạn mức Gemini.
 */
public final class AiUsage {

    public static final String DDL = "CREATE TABLE IF NOT EXISTS ai_usage ( "
            + "  day DATE NOT NULL, "
            + "  kind VARCHAR(20) NOT NULL, "
            + "  count INT NOT NULL DEFAULT 0, "
            + "  PRIMARY KEY (day, kind) "
            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

    public static final String EXPLAIN = "explain";
    public static final String IMPORT = "import";
    public static final String GENERATE = "generate";
    public static final String GRADE = "grade";
    public static final String PRACTICE = "practice";

    private AiUsage() {
    }

    public static void record(String kind) {
        if (!DatabaseManager.isMariaDbAvailable()) return;
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "INSERT INTO ai_usage (day, kind, count) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE count = count + 1")) {
            ps.setDate(1, Date.valueOf(LocalDate.now(ProgressStore.VN)));
            ps.setString(2, kind);
            ps.executeUpdate();
        } catch (Exception e) {
            System.err.println("[MariaDB] ai usage error: " + e.getMessage());
        }
    }
}
