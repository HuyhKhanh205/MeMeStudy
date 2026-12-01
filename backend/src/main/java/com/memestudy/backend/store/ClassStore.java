package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.UserDto;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Lớp học: giáo viên tạo lớp (có mã tham gia), học sinh nhập mã để vào lớp, giáo viên tạo tài khoản hàng loạt,
 * và giao đề cho một số lớp.
 * <p>
 * Quy tắc giao đề: đề <b>không</b> gắn lớp nào → mọi học sinh thấy (giống trước đây); đề gắn lớp → chỉ học sinh
 * trong các lớp đó thấy và làm được.
 */
public final class ClassStore {

    public static final String[] DDL = {
            "CREATE TABLE IF NOT EXISTS classes ( "
                    + "  id INT AUTO_INCREMENT PRIMARY KEY, "
                    + "  name VARCHAR(80) NOT NULL, "
                    + "  code VARCHAR(12) NOT NULL UNIQUE, "
                    + "  teacher_id INT NOT NULL, "
                    + "  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, "
                    + "  CONSTRAINT fk_classes_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            "CREATE TABLE IF NOT EXISTS class_members ( "
                    + "  class_id INT NOT NULL, "
                    + "  user_id INT NOT NULL, "
                    + "  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, "
                    + "  PRIMARY KEY (class_id, user_id), "
                    + "  CONSTRAINT fk_class_members_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE, "
                    + "  CONSTRAINT fk_class_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            "CREATE TABLE IF NOT EXISTS exam_classes ( "
                    + "  exam_id INT NOT NULL, "
                    + "  class_id INT NOT NULL, "
                    + "  PRIMARY KEY (exam_id, class_id), "
                    + "  CONSTRAINT fk_exam_classes_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE, "
                    + "  CONSTRAINT fk_exam_classes_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    };

    /** Bỏ chữ dễ nhầm (O/0, I/1) để học sinh gõ mã không sai. */
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();
    public static final int MAX_BULK = 60;

    private ClassStore() {
    }

    private static boolean isAdmin(UserDto u) {
        return u != null && "ADMIN".equalsIgnoreCase(u.getRole());
    }

    // ------------------------------------------------------------ Giáo viên quản lý lớp

    /** Lớp của giáo viên (quản trị thấy tất cả). */
    public static List<Map<String, Object>> list(UserDto teacher) throws SQLException {
        String sql = "SELECT c.id, c.name, c.code, c.created_at, u.full_name AS teacher_name, "
                + " (SELECT COUNT(*) FROM class_members m WHERE m.class_id = c.id) AS members, "
                + " (SELECT COUNT(*) FROM exam_classes e WHERE e.class_id = c.id) AS exams "
                + "FROM classes c JOIN users u ON u.id = c.teacher_id "
                + (isAdmin(teacher) ? "" : "WHERE c.teacher_id = ? ")
                + "ORDER BY c.name, c.id";
        List<Map<String, Object>> out = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            if (!isAdmin(teacher)) ps.setInt(1, teacher.getId());
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> m = classRow(rs);
                    m.put("memberCount", rs.getInt("members"));
                    m.put("examCount", rs.getInt("exams"));
                    out.add(m);
                }
            }
        }
        return out;
    }

    private static Map<String, Object> classRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("id"));
        m.put("name", rs.getString("name"));
        m.put("code", rs.getString("code"));
        m.put("teacherName", rs.getString("teacher_name"));
        Timestamp at = rs.getTimestamp("created_at");
        m.put("createdAt", at == null ? null : at.getTime());
        return m;
    }

    /** Chủ lớp (teacher_id), null nếu lớp không tồn tại. */
    public static Integer ownerOf(int classId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT teacher_id FROM classes WHERE id = ?")) {
            ps.setInt(1, classId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getInt(1) : null;
            }
        }
    }

    /** Giáo viên có quyền với lớp này không (quản trị: mọi lớp). */
    public static boolean canManage(UserDto u, int classId) throws SQLException {
        Integer owner = ownerOf(classId);
        return owner != null && (isAdmin(u) || owner == u.getId());
    }

    public static Map<String, Object> create(int teacherId, String name) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            for (int tries = 0; tries < 20; tries++) {
                String code = newCode();
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO classes (name, code, teacher_id) VALUES (?, ?, ?)", Statement.RETURN_GENERATED_KEYS)) {
                    ps.setString(1, name);
                    ps.setString(2, code);
                    ps.setInt(3, teacherId);
                    ps.executeUpdate();
                    try (ResultSet keys = ps.getGeneratedKeys()) {
                        keys.next();
                        return detail(keys.getInt(1));
                    }
                } catch (java.sql.SQLIntegrityConstraintViolationException dup) {
                    // trùng mã → thử mã khác
                }
            }
        }
        throw new SQLException("Không sinh được mã lớp");
    }

    private static String newCode() {
        StringBuilder sb = new StringBuilder(6);
        for (int i = 0; i < 6; i++) sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
        return sb.toString();
    }

    /** Chi tiết lớp: thông tin, học sinh (kèm số bài, điểm TB), đề đã giao. null nếu không có lớp. */
    public static Map<String, Object> detail(int classId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            Map<String, Object> m;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT c.id, c.name, c.code, c.created_at, u.full_name AS teacher_name "
                            + "FROM classes c JOIN users u ON u.id = c.teacher_id WHERE c.id = ?")) {
                ps.setInt(1, classId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) return null;
                    m = classRow(rs);
                }
            }
            List<Map<String, Object>> members = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT u.id, u.full_name, u.username, m.joined_at, "
                            + " (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id AND a.mode <> 'practice') AS n, "
                            + " (SELECT ROUND(AVG(a.score)) FROM attempts a WHERE a.user_id = u.id AND a.mode <> 'practice') AS avg "
                            + "FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = ? ORDER BY u.full_name")) {
                ps.setInt(1, classId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Map<String, Object> s = new LinkedHashMap<>();
                        s.put("userId", rs.getInt("id"));
                        s.put("fullName", rs.getString("full_name"));
                        s.put("username", rs.getString("username"));
                        Timestamp at = rs.getTimestamp("joined_at");
                        s.put("joinedAt", at == null ? null : at.getTime());
                        s.put("submissionCount", rs.getInt("n"));
                        Object avg = rs.getObject("avg");
                        s.put("averageScore", avg == null ? null : ((Number) avg).intValue());
                        members.add(s);
                    }
                }
            }
            List<Map<String, Object>> exams = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT e.id, e.title FROM exam_classes ec JOIN exams e ON e.id = ec.exam_id WHERE ec.class_id = ? ORDER BY e.id DESC")) {
                ps.setInt(1, classId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Map<String, Object> e = new LinkedHashMap<>();
                        e.put("examId", rs.getInt(1));
                        e.put("title", rs.getString(2));
                        exams.add(e);
                    }
                }
            }
            m.put("memberCount", members.size());
            m.put("examCount", exams.size());
            m.put("members", members);
            m.put("exams", exams);
            return m;
        }
    }

    public static void rename(int classId, String name) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("UPDATE classes SET name = ? WHERE id = ?")) {
            ps.setString(1, name);
            ps.setInt(2, classId);
            ps.executeUpdate();
        }
    }

    /** Đổi mã tham gia (vd lỡ để lộ mã). Học sinh đã trong lớp không bị ảnh hưởng. */
    public static String regenerateCode(int classId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            for (int tries = 0; tries < 20; tries++) {
                String code = newCode();
                try (PreparedStatement ps = conn.prepareStatement("UPDATE classes SET code = ? WHERE id = ?")) {
                    ps.setString(1, code);
                    ps.setInt(2, classId);
                    ps.executeUpdate();
                    return code;
                } catch (java.sql.SQLIntegrityConstraintViolationException dup) {
                    // thử mã khác
                }
            }
        }
        throw new SQLException("Không sinh được mã lớp");
    }

    /** Xoá lớp (học sinh và đề giữ nguyên; đề chỉ giao cho lớp này sẽ hiện lại với mọi học sinh). */
    public static void delete(int classId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("DELETE FROM classes WHERE id = ?")) {
            ps.setInt(1, classId);
            ps.executeUpdate();
        }
    }

    public static boolean removeMember(int classId, int userId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("DELETE FROM class_members WHERE class_id = ? AND user_id = ?")) {
            ps.setInt(1, classId);
            ps.setInt(2, userId);
            return ps.executeUpdate() > 0;
        }
    }

    /**
     * Tạo tài khoản học sinh hàng loạt và cho vào lớp. Mật khẩu ngẫu nhiên 6 số, chỉ trả về MỘT lần
     * (máy chủ chỉ lưu bản băm BCrypt).
     *
     * @return [{ userId, fullName, username, password }]
     */
    public static List<Map<String, Object>> bulkCreateStudents(int classId, String className, List<String> names)
            throws SQLException {
        List<Map<String, Object>> created = new ArrayList<>();
        for (String raw : names) {
            String fullName = raw.trim().replaceAll("\\s+", " ");
            if (fullName.length() > 120) fullName = fullName.substring(0, 120);
            String username = uniqueUsername(fullName);
            String password = String.format("%06d", RANDOM.nextInt(1_000_000));
            UserDto u = InMemoryStore.registerUser(username, password, fullName, "USER");
            addMember(classId, u.getId(), className);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("userId", u.getId());
            row.put("fullName", fullName);
            row.put("username", username);
            row.put("password", password);
            created.add(row);
        }
        return created;
    }

    /** "Nguyễn Văn An" → "annv" + 2–4 số, không trùng tài khoản có sẵn. */
    static String uniqueUsername(String fullName) {
        String plain = Normalizer.normalize(fullName, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replace('đ', 'd').replace('Đ', 'D')
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ").trim();
        String[] parts = plain.isEmpty() ? new String[] { "hs" } : plain.split("\\s+");
        StringBuilder base = new StringBuilder(parts[parts.length - 1]);
        for (int i = 0; i < parts.length - 1; i++) base.append(parts[i].charAt(0));
        String stem = base.length() > 20 ? base.substring(0, 20) : base.toString();
        if (stem.length() < 2) stem = "hs" + stem;
        for (int digits = 2; ; digits++) {
            int bound = (int) Math.pow(10, Math.min(digits, 6));
            for (int tries = 0; tries < 10; tries++) {
                String candidate = stem + RANDOM.nextInt(bound / 10, bound);
                if (InMemoryStore.findByUsername(candidate) == null) return candidate;
            }
        }
    }

    // ------------------------------------------------------------ Học sinh

    private static void addMember(int classId, int userId, String className) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT IGNORE INTO class_members (class_id, user_id) VALUES (?, ?)")) {
                ps.setInt(1, classId);
                ps.setInt(2, userId);
                ps.executeUpdate();
            }
            // Tên lớp hiển thị ở hồ sơ / bảng điểm
            try (PreparedStatement ps = conn.prepareStatement("UPDATE users SET class_name = ? WHERE id = ?")) {
                ps.setString(1, className.length() > 50 ? className.substring(0, 50) : className);
                ps.setInt(2, userId);
                ps.executeUpdate();
            }
        }
    }

    /** Học sinh nhập mã → vào lớp. null nếu mã sai. */
    public static Map<String, Object> join(int userId, String code) throws SQLException {
        Integer classId = null;
        String name = null;
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT id, name FROM classes WHERE code = ?")) {
            ps.setString(1, code.trim().toUpperCase(Locale.ROOT));
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    classId = rs.getInt(1);
                    name = rs.getString(2);
                }
            }
        }
        if (classId == null) return null;
        addMember(classId, userId, name);
        final Integer joinedId = classId;
        return mine(userId).stream().filter(c -> c.get("id").equals(joinedId)).findFirst().orElse(null);
    }

    /** Lớp của học sinh. */
    public static List<Map<String, Object>> mine(int userId) throws SQLException {
        List<Map<String, Object>> out = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT c.id, c.name, u.full_name AS teacher_name, m.joined_at, "
                             + " (SELECT COUNT(*) FROM class_members x WHERE x.class_id = c.id) AS members "
                             + "FROM class_members m JOIN classes c ON c.id = m.class_id "
                             + "JOIN users u ON u.id = c.teacher_id WHERE m.user_id = ? ORDER BY m.joined_at")) {
            ps.setInt(1, userId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getInt("id"));
                    m.put("name", rs.getString("name"));
                    m.put("teacherName", rs.getString("teacher_name"));
                    m.put("memberCount", rs.getInt("members"));
                    Timestamp at = rs.getTimestamp("joined_at");
                    m.put("joinedAt", at == null ? null : at.getTime());
                    out.add(m);
                }
            }
        }
        return out;
    }

    // ------------------------------------------------------------ Giao đề cho lớp

    public static List<Integer> classIdsOf(int examId) throws SQLException {
        List<Integer> ids = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT class_id FROM exam_classes WHERE exam_id = ? ORDER BY class_id")) {
            ps.setInt(1, examId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) ids.add(rs.getInt(1));
            }
        }
        return ids;
    }

    /** Thay danh sách lớp được giao đề (rỗng = mọi học sinh). */
    public static void setExamClasses(int examId, Collection<Integer> classIds) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement ps = conn.prepareStatement("DELETE FROM exam_classes WHERE exam_id = ?")) {
                    ps.setInt(1, examId);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = conn.prepareStatement("INSERT INTO exam_classes (exam_id, class_id) VALUES (?, ?)")) {
                    for (Integer id : new HashSet<>(classIds)) {
                        ps.setInt(1, examId);
                        ps.setInt(2, id);
                        ps.addBatch();
                    }
                    ps.executeBatch();
                }
                conn.commit();
            } catch (SQLException | RuntimeException e) {
                conn.rollback();
                throw e;
            }
        }
    }

    /** Đề giáo viên giao mà học sinh này KHÔNG được thấy / làm (chưa ở lớp được giao). */
    public static Set<Integer> blockedExams(int userId) {
        Set<Integer> out = new HashSet<>();
        if (!DatabaseManager.isMariaDbAvailable()) return out;
        // Đề giáo viên tạo (exam_order = 0) chỉ dành cho học sinh ĐÃ VÀO LỚP:
        //  - đề đã chọn lớp  → học sinh thuộc một trong các lớp đó;
        //  - đề chưa chọn lớp → học sinh thuộc một lớp bất kỳ của giáo viên tạo đề.
        // Học sinh chưa vào lớp nào không thấy đề giáo viên giao. Bài của vòng thi không bị chặn ở đây.
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT e.id FROM exams e WHERE e.exam_order = 0 AND NOT ("
                             + " EXISTS (SELECT 1 FROM exam_classes ec JOIN class_members m ON m.class_id = ec.class_id"
                             + "         WHERE ec.exam_id = e.id AND m.user_id = ?)"
                             + " OR (NOT EXISTS (SELECT 1 FROM exam_classes ec WHERE ec.exam_id = e.id)"
                             + "     AND EXISTS (SELECT 1 FROM teacher_assignments ta JOIN classes c ON c.teacher_id = ta.teacher_id"
                             + "                 JOIN class_members m ON m.class_id = c.id"
                             + "                 WHERE ta.exam_id = e.id AND m.user_id = ?)))")) {
            ps.setInt(1, userId);
            ps.setInt(2, userId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) out.add(rs.getInt(1));
            }
        } catch (Exception e) {
            System.err.println("[MariaDB] blockedExams error: " + e.getMessage());
            DatabaseManager.failIfProduction(e);
        }
        return out;
    }
}
