package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.UserDto;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Nhật ký thao tác: ai làm gì, lúc nào (tạo / sửa / xoá đề, lớp, tài khoản, đợt thi…).
 * Không ghi mật khẩu hay nội dung nhạy cảm. Ghi lỗi thì bỏ qua (không làm hỏng thao tác chính).
 */
public final class AuditLog {

    public static final String DDL = "CREATE TABLE IF NOT EXISTS audit_log ( "
            + "  id INT AUTO_INCREMENT PRIMARY KEY, "
            + "  actor_id INT DEFAULT NULL, "
            + "  actor_name VARCHAR(120) DEFAULT NULL, "
            + "  action VARCHAR(40) NOT NULL, "
            + "  target_type VARCHAR(20) DEFAULT NULL, "
            + "  target_id VARCHAR(40) DEFAULT NULL, "
            + "  detail VARCHAR(500) DEFAULT NULL, "
            + "  created_at BIGINT NOT NULL, "
            + "  KEY idx_audit_created (created_at), "
            + "  KEY idx_audit_actor (actor_id) "
            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

    private AuditLog() {
    }

    public static void record(UserDto actor, String action, String targetType, Object targetId, String detail) {
        if (!DatabaseManager.isMariaDbAvailable()) return;
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, created_at) "
                             + "VALUES (?, ?, ?, ?, ?, ?, ?)")) {
            if (actor == null) ps.setNull(1, java.sql.Types.INTEGER);
            else ps.setInt(1, actor.getId());
            ps.setString(2, actor == null ? null : clip(actor.getFullName() + " (@" + actor.getUsername() + ")", 120));
            ps.setString(3, clip(action, 40));
            ps.setString(4, targetType);
            ps.setString(5, targetId == null ? null : clip(String.valueOf(targetId), 40));
            ps.setString(6, clip(detail, 500));
            ps.setLong(7, System.currentTimeMillis());
            ps.executeUpdate();
        } catch (Exception e) {
            System.err.println("[MariaDB] audit log error: " + e.getMessage());
        }
    }

    /** Mới nhất trước; lọc theo người làm / loại thao tác; phân trang bằng {@code before} (id). */
    public static List<Map<String, Object>> list(Integer actorId, String action, Integer before, int limit)
            throws SQLException {
        StringBuilder sql = new StringBuilder("SELECT * FROM audit_log WHERE 1 = 1");
        List<Object> args = new ArrayList<>();
        if (actorId != null) {
            sql.append(" AND actor_id = ?");
            args.add(actorId);
        }
        if (action != null && !action.isBlank()) {
            sql.append(" AND action LIKE ?");
            args.add(action.trim() + "%");
        }
        if (before != null) {
            sql.append(" AND id < ?");
            args.add(before);
        }
        sql.append(" ORDER BY id DESC LIMIT ?");
        args.add(Math.max(1, Math.min(200, limit)));
        List<Map<String, Object>> out = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql.toString())) {
            for (int i = 0; i < args.size(); i++) ps.setObject(i + 1, args.get(i));
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getInt("id"));
                    Object actor = rs.getObject("actor_id");
                    m.put("actorId", actor == null ? null : ((Number) actor).intValue());
                    m.put("actorName", rs.getString("actor_name"));
                    m.put("action", rs.getString("action"));
                    m.put("targetType", rs.getString("target_type"));
                    m.put("targetId", rs.getString("target_id"));
                    m.put("detail", rs.getString("detail"));
                    m.put("createdAt", rs.getLong("created_at"));
                    out.add(m);
                }
            }
        }
        return out;
    }

    private static String clip(String s, int max) {
        if (s == null) return null;
        return s.length() > max ? s.substring(0, max) : s;
    }
}
