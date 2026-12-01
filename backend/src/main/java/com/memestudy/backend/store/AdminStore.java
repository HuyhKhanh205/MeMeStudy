package com.memestudy.backend.store;

import com.memestudy.backend.ai.ExamImportService.DraftQuestion;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ChoiceDto;
import com.memestudy.backend.model.QuestionDto;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.mindrot.jbcrypt.BCrypt;

/** Truy vấn / thao tác dành riêng cho quản trị viên: tài khoản, đợt thi & vòng thi, thống kê toàn hệ thống. */
public final class AdminStore {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String PASSWORD_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
    public static final int PAGE_SIZE = 50;

    private AdminStore() {
    }

    /** Mật khẩu tạm 8 ký tự (bỏ chữ dễ nhầm l/1/o/0). */
    public static String newPassword() {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 8; i++) sb.append(PASSWORD_CHARS.charAt(RANDOM.nextInt(PASSWORD_CHARS.length())));
        return sb.toString();
    }

    // ================================================================ Tài khoản

    private static final String USER_COLUMNS = "u.id, u.username, u.full_name, u.role, u.status, u.class_name, u.created_at, "
            + "(SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id AND a.mode <> 'practice') AS submissions, "
            + "(SELECT COUNT(*) FROM class_members m WHERE m.user_id = u.id) "
            + "  + (SELECT COUNT(*) FROM classes c WHERE c.teacher_id = u.id) AS class_count, "
            + "(SELECT COUNT(*) FROM teacher_assignments ta JOIN exams e ON e.id = ta.exam_id AND e.exam_order = 0 "
            + "  WHERE ta.teacher_id = u.id) AS exam_count";

    private static Map<String, Object> userRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("id"));
        m.put("username", rs.getString("username"));
        m.put("fullName", rs.getString("full_name"));
        m.put("role", rs.getString("role"));
        m.put("status", rs.getString("status"));
        m.put("className", rs.getString("class_name"));
        Timestamp at = rs.getTimestamp("created_at");
        m.put("createdAt", at == null ? null : at.getTime());
        m.put("submissionCount", rs.getInt("submissions"));
        m.put("classCount", rs.getInt("class_count"));
        m.put("examCount", rs.getInt("exam_count"));
        return m;
    }

    /** Danh sách tài khoản (lọc vai trò / trạng thái / từ khoá), kèm tổng số và số tài khoản chờ duyệt. */
    public static Map<String, Object> users(String role, String status, String q, int page) throws SQLException {
        StringBuilder where = new StringBuilder(" WHERE 1 = 1");
        List<Object> args = new ArrayList<>();
        if (role != null && !role.isBlank()) {
            where.append(" AND u.role = ?");
            args.add(role.toUpperCase());
        }
        if (status != null && !status.isBlank()) {
            where.append(" AND u.status = ?");
            args.add(status.toUpperCase());
        }
        if (q != null && !q.isBlank()) {
            where.append(" AND (u.username LIKE ? OR u.full_name LIKE ?)");
            args.add("%" + q.trim() + "%");
            args.add("%" + q.trim() + "%");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            try (PreparedStatement ps = conn.prepareStatement("SELECT COUNT(*) FROM users u" + where)) {
                for (int i = 0; i < args.size(); i++) ps.setObject(i + 1, args.get(i));
                try (ResultSet rs = ps.executeQuery()) {
                    rs.next();
                    out.put("total", rs.getInt(1));
                }
            }
            List<Map<String, Object>> list = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement("SELECT " + USER_COLUMNS + " FROM users u" + where
                    + " ORDER BY (u.status = 'PENDING') DESC, u.role, u.full_name LIMIT ? OFFSET ?")) {
                int i = 1;
                for (Object a : args) ps.setObject(i++, a);
                ps.setInt(i++, PAGE_SIZE);
                ps.setInt(i, Math.max(0, page) * PAGE_SIZE);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) list.add(userRow(rs));
                }
            }
            out.put("users", list);
            out.put("page", page);
            out.put("pageSize", PAGE_SIZE);
            try (PreparedStatement ps = conn.prepareStatement("SELECT COUNT(*) FROM users WHERE status = 'PENDING'");
                 ResultSet rs = ps.executeQuery()) {
                rs.next();
                out.put("pendingCount", rs.getInt(1));
            }
        }
        return out;
    }

    /** Chi tiết tài khoản: thông tin, lớp, bài làm gần đây, đề đã tạo. null nếu không có. */
    public static Map<String, Object> userDetail(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            Map<String, Object> user;
            try (PreparedStatement ps = conn.prepareStatement("SELECT " + USER_COLUMNS + " FROM users u WHERE u.id = ?")) {
                ps.setInt(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) return null;
                    user = userRow(rs);
                }
            }
            List<Map<String, Object>> classes = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT c.id, c.name, 'MEMBER' AS relation FROM class_members m JOIN classes c ON c.id = m.class_id WHERE m.user_id = ? "
                            + "UNION ALL SELECT c.id, c.name, 'TEACHER' FROM classes c WHERE c.teacher_id = ? ORDER BY 2")) {
                ps.setInt(1, id);
                ps.setInt(2, id);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Map<String, Object> c = new LinkedHashMap<>();
                        c.put("id", rs.getInt(1));
                        c.put("name", rs.getString(2));
                        c.put("relation", rs.getString(3));
                        classes.add(c);
                    }
                }
            }
            List<Map<String, Object>> attempts = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT id, exam_id, exam_title, score, mode, submitted_at FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 10")) {
                ps.setInt(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Map<String, Object> a = new LinkedHashMap<>();
                        a.put("attemptId", rs.getInt(1));
                        a.put("examId", rs.getInt(2));
                        a.put("examTitle", rs.getString(3));
                        a.put("score", rs.getInt(4));
                        a.put("mode", rs.getString(5));
                        a.put("submittedAt", rs.getString(6));
                        attempts.add(a);
                    }
                }
            }
            List<Map<String, Object>> exams = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT e.id, e.title FROM teacher_assignments ta JOIN exams e ON e.id = ta.exam_id AND e.exam_order = 0 "
                            + "WHERE ta.teacher_id = ? ORDER BY e.id DESC")) {
                ps.setInt(1, id);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Map<String, Object> e = new LinkedHashMap<>();
                        e.put("examId", rs.getInt(1));
                        e.put("title", rs.getString(2));
                        exams.add(e);
                    }
                }
            }
            user.put("classes", classes);
            user.put("recentAttempts", attempts);
            user.put("exams", exams);
            return user;
        }
    }

    /** Số quản trị viên đang hoạt động (để không khoá / hạ quyền admin cuối cùng). */
    public static int activeAdmins() throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT COUNT(*) FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'");
             ResultSet rs = ps.executeQuery()) {
            rs.next();
            return rs.getInt(1);
        }
    }

    public static void setStatus(int id, String status) throws SQLException {
        update("UPDATE users SET status = ? WHERE id = ?", status, id);
    }

    public static void setRole(int id, String role) throws SQLException {
        update("UPDATE users SET role = ? WHERE id = ?", role, id);
    }

    public static void setPassword(int id, String password) throws SQLException {
        update("UPDATE users SET password_hash = ? WHERE id = ?", BCrypt.hashpw(password, BCrypt.gensalt()), id);
    }

    private static void update(String sql, String value, int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, value);
            ps.setInt(2, id);
            ps.executeUpdate();
        }
    }

    // ================================================================ Đợt thi & vòng thi

    /** Các đợt thi (mới nhất trước) kèm vòng và bài của vòng. */
    public static List<Map<String, Object>> seasons() throws SQLException {
        List<Map<String, Object>> out = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT id, name, status, start_date, end_date, description FROM seasons ORDER BY id DESC");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> s = new LinkedHashMap<>();
                    s.put("id", rs.getString(1));
                    s.put("name", rs.getString(2));
                    s.put("status", rs.getString(3));
                    s.put("startDate", rs.getString(4));
                    s.put("endDate", rs.getString(5));
                    s.put("description", rs.getString(6));
                    s.put("rounds", new ArrayList<Map<String, Object>>());
                    out.add(s);
                }
            }
            Map<Integer, Map<String, Object>> roundById = new LinkedHashMap<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT id, season_id, round_order, round_number, title, description, duration_minutes, admin_locked "
                            + "FROM rounds ORDER BY season_id, round_order");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> r = new LinkedHashMap<>();
                    r.put("id", rs.getInt(1));
                    r.put("seasonId", rs.getString(2));
                    r.put("order", rs.getInt(3));
                    r.put("roundNumber", rs.getString(4));
                    r.put("title", rs.getString(5));
                    r.put("description", rs.getString(6));
                    r.put("durationMinutes", rs.getInt(7));
                    r.put("locked", rs.getBoolean(8));
                    r.put("exams", new ArrayList<Map<String, Object>>());
                    roundById.put(rs.getInt(1), r);
                    for (Map<String, Object> s : out) {
                        if (s.get("id").equals(rs.getString(2))) {
                            @SuppressWarnings("unchecked")
                            List<Map<String, Object>> rounds = (List<Map<String, Object>>) s.get("rounds");
                            rounds.add(r);
                        }
                    }
                }
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT e.id, e.round_id, e.exam_order, e.title FROM exams e WHERE e.exam_order > 0 ORDER BY e.round_id, e.exam_order");
                 ResultSet rs = ps.executeQuery()) {
                // Đúng số câu học sinh nhận (bài chưa có câu riêng dùng câu của bài cùng thứ tự — xem questionsForExam)
                List<QuestionDto> allQuestions = InMemoryStore.getQuestions();
                while (rs.next()) {
                    Map<String, Object> r = roundById.get(rs.getInt(2));
                    if (r == null) continue;
                    Map<String, Object> e = new LinkedHashMap<>();
                    e.put("id", rs.getInt(1));
                    e.put("order", rs.getInt(3));
                    e.put("title", rs.getString(4));
                    e.put("questionCount", InMemoryStore.questionsForExam(allQuestions, rs.getInt(1)).size());
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> exams = (List<Map<String, Object>>) r.get("exams");
                    exams.add(e);
                }
            }
        }
        return out;
    }

    public static boolean seasonExists(String id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT 1 FROM seasons WHERE id = ?")) {
            ps.setString(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next();
            }
        }
    }

    /**
     * Tạo đợt thi mới (trạng thái UPCOMING). copyFrom: nhân bản các vòng + bài của vòng (kèm câu hỏi) từ đợt đó.
     * Mã vòng mới = mã lớn nhất + 1…; mã bài = mã vòng * 100 + thứ tự (bỏ qua nếu trùng).
     */
    public static void createSeason(String id, String name, String start, String end, String description, String copyFrom)
            throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO seasons (id, name, status, start_date, end_date, total_rounds_participated, highest_score, description) "
                                + "VALUES (?, ?, 'UPCOMING', ?, ?, 0, 0, ?)")) {
                    ps.setString(1, id);
                    ps.setString(2, name);
                    ps.setString(3, start);
                    ps.setString(4, end);
                    ps.setString(5, description);
                    ps.executeUpdate();
                }
                if (copyFrom != null && !copyFrom.isBlank()) copyRounds(conn, copyFrom, id);
                conn.commit();
            } catch (SQLException | RuntimeException e) {
                conn.rollback();
                throw e;
            }
        }
    }

    private static void copyRounds(Connection conn, String fromSeason, String toSeason) throws SQLException {
        int nextRoundId;
        try (PreparedStatement ps = conn.prepareStatement("SELECT COALESCE(MAX(id), 0) + 1 FROM rounds");
             ResultSet rs = ps.executeQuery()) {
            rs.next();
            nextRoundId = rs.getInt(1);
        }
        List<Object[]> rounds = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT id, round_order, round_number, title, description, duration_minutes, question_count "
                        + "FROM rounds WHERE season_id = ? ORDER BY round_order")) {
            ps.setString(1, fromSeason);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rounds.add(new Object[] { rs.getInt(1), rs.getInt(2), rs.getString(3), rs.getString(4),
                            rs.getString(5), rs.getInt(6), rs.getInt(7) });
                }
            }
        }
        List<QuestionDto> allQuestions = InMemoryStore.getQuestions();
        Integer prevRound = null;
        for (Object[] r : rounds) {
            int oldId = (Integer) r[0];
            int newId = nextRoundId++;
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO rounds (id, season_id, prerequisite_round_id, round_order, round_number, title, description, "
                            + "duration_minutes, question_count, is_open, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")) {
                ps.setInt(1, newId);
                ps.setString(2, toSeason);
                if (prevRound == null) ps.setNull(3, java.sql.Types.INTEGER);
                else ps.setInt(3, prevRound);
                ps.setInt(4, (Integer) r[1]);
                ps.setString(5, (String) r[2]);
                ps.setString(6, (String) r[3]);
                ps.setString(7, (String) r[4]);
                ps.setInt(8, (Integer) r[5]);
                ps.setInt(9, (Integer) r[6]);
                ps.setBoolean(10, prevRound == null);
                ps.setString(11, prevRound == null ? "IN_PROGRESS" : "LOCKED");
                ps.executeUpdate();
            }
            prevRound = newId;
            List<Object[]> exams = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT id, exam_order, title, duration_minutes FROM exams WHERE round_id = ? AND exam_order > 0 ORDER BY exam_order")) {
                ps.setInt(1, oldId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) exams.add(new Object[] { rs.getInt(1), rs.getInt(2), rs.getString(3), rs.getInt(4) });
                }
            }
            Integer prevExam = null;
            for (Object[] e : exams) {
                int newExamId = newId * 100 + (Integer) e[1];
                List<DraftQuestion> drafts = new ArrayList<>();
                for (QuestionDto q : InMemoryStore.questionsForExam(allQuestions, (Integer) e[0])) {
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
                    d.setAnswerType(q.getAnswerType());
                    d.setAnswerText(q.getAnswerText());
                    d.setExplanation(q.getExplanation());
                    d.setImageUrl(TeacherStore.copyMedia(conn, q.getImageUrl()));
                    d.setAudioUrl(TeacherStore.copyMedia(conn, q.getAudioUrl()));
                    drafts.add(d);
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO exams (id, round_id, prerequisite_exam_id, exam_order, title, question_count, duration_minutes) "
                                + "VALUES (?, ?, ?, ?, ?, ?, ?)")) {
                    ps.setInt(1, newExamId);
                    ps.setInt(2, newId);
                    if (prevExam == null) ps.setNull(3, java.sql.Types.INTEGER);
                    else ps.setInt(3, prevExam);
                    ps.setInt(4, (Integer) e[1]);
                    ps.setString(5, (String) e[2]);
                    ps.setInt(6, drafts.size());
                    ps.setInt(7, (Integer) e[3]);
                    ps.executeUpdate();
                }
                InMemoryStore.insertQuestions(conn, newExamId, drafts);
                prevExam = newExamId;
            }
        }
    }

    public static void updateSeason(String id, String name, String start, String end, String description) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "UPDATE seasons SET name = ?, start_date = ?, end_date = ?, description = ? WHERE id = ?")) {
            ps.setString(1, name);
            ps.setString(2, start);
            ps.setString(3, end);
            ps.setString(4, description);
            ps.setString(5, id);
            ps.executeUpdate();
        }
    }

    /** Chọn đợt đang diễn ra: các đợt ACTIVE khác chuyển ARCHIVED. */
    public static void activateSeason(String id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement ps = conn.prepareStatement("UPDATE seasons SET status = 'ARCHIVED' WHERE status = 'ACTIVE' AND id <> ?")) {
                    ps.setString(1, id);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = conn.prepareStatement("UPDATE seasons SET status = 'ACTIVE' WHERE id = ?")) {
                    ps.setString(1, id);
                    ps.executeUpdate();
                }
                conn.commit();
            } catch (SQLException | RuntimeException e) {
                conn.rollback();
                throw e;
            }
        }
    }

    /** Sửa vòng: tên, mô tả, thời gian, khoá với mọi học sinh. false nếu không có vòng. */
    public static boolean updateRound(int id, String title, String description, int duration, boolean locked) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "UPDATE rounds SET title = ?, description = ?, duration_minutes = ?, admin_locked = ? WHERE id = ?")) {
            ps.setString(1, title);
            ps.setString(2, description);
            ps.setInt(3, duration);
            ps.setBoolean(4, locked);
            ps.setInt(5, id);
            return ps.executeUpdate() > 0;
        }
    }

    // ================================================================ Thống kê

    private static int count(Connection conn, String sql, Object... args) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getInt(1) : 0;
            }
        }
    }

    /** Số liệu toàn hệ thống cho màn Tổng quan của quản trị viên. */
    public static Map<String, Object> stats() throws SQLException {
        Map<String, Object> out = new LinkedHashMap<>();
        LocalDate today = LocalDate.now(ProgressStore.VN);
        try (Connection conn = DatabaseManager.getConnection()) {
            Map<String, Integer> byRole = new LinkedHashMap<>();
            for (String role : new String[] { "USER", "TEACHER", "ADMIN" }) {
                byRole.put(role, count(conn, "SELECT COUNT(*) FROM users WHERE role = ?", role));
            }
            out.put("usersByRole", byRole);
            out.put("pendingTeachers", count(conn, "SELECT COUNT(*) FROM users WHERE status = 'PENDING'"));
            out.put("lockedUsers", count(conn, "SELECT COUNT(*) FROM users WHERE status = 'LOCKED'"));
            out.put("newUsers7d", count(conn,
                    "SELECT COUNT(*) FROM users WHERE created_at >= ?", Timestamp.valueOf(today.minusDays(6).atStartOfDay())));
            String since7 = today.minusDays(6).atStartOfDay(ProgressStore.VN).toInstant().toString();
            long since7ms = today.minusDays(6).atStartOfDay(ProgressStore.VN).toInstant().toEpochMilli();
            out.put("activeStudents7d", count(conn,
                    "SELECT COUNT(DISTINCT x.uid) FROM ("
                            + " SELECT a.user_id AS uid FROM attempts a JOIN users u ON u.id = a.user_id AND u.role = 'USER' WHERE a.submitted_at >= ?"
                            + " UNION SELECT p.user_id FROM practice_sessions p WHERE p.created_at >= ?"
                            + " UNION SELECT r.user_id FROM mistake_reviews r WHERE r.last_reviewed_at >= ?) x",
                    since7, since7ms, since7ms));
            out.put("exams", Map.of(
                    "round", count(conn, "SELECT COUNT(*) FROM exams WHERE exam_order > 0"),
                    "teacher", count(conn, "SELECT COUNT(*) FROM exams WHERE exam_order = 0")));
            out.put("classes", count(conn, "SELECT COUNT(*) FROM classes"));
            out.put("submissionsTotal", count(conn, "SELECT COUNT(*) FROM attempts WHERE mode <> 'practice'"));

            // Bài nộp 14 ngày (giờ VN)
            Map<String, Integer> perDay = new LinkedHashMap<>();
            for (int i = 13; i >= 0; i--) perDay.put(today.minusDays(i).toString(), 0);
            String since14 = today.minusDays(13).atStartOfDay(ProgressStore.VN).toInstant().toString();
            try (PreparedStatement ps = conn.prepareStatement("SELECT submitted_at FROM attempts WHERE submitted_at >= ?")) {
                ps.setString(1, since14);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        LocalDate d = ProgressStore.vnDay(rs.getString(1));
                        if (d != null) perDay.computeIfPresent(d.toString(), (k, v) -> v + 1);
                    }
                }
            }
            List<Map<String, Object>> days = new ArrayList<>();
            perDay.forEach((d, n) -> days.add(Map.of("day", d, "count", n)));
            out.put("submissionsPerDay", days);

            out.put("topTeachers", top(conn,
                    "SELECT u.full_name, COUNT(a.id) AS n FROM attempts a JOIN teacher_assignments ta ON ta.exam_id = a.exam_id "
                            + "JOIN users u ON u.id = ta.teacher_id WHERE a.mode <> 'practice' GROUP BY u.id, u.full_name ORDER BY n DESC LIMIT 5"));
            out.put("topClasses", top(conn,
                    "SELECT c.name, COUNT(a.id) AS n FROM classes c JOIN class_members m ON m.class_id = c.id "
                            + "JOIN attempts a ON a.user_id = m.user_id AND a.mode <> 'practice' GROUP BY c.id, c.name ORDER BY n DESC LIMIT 5"));

            // Lượt dùng AI 14 ngày theo loại
            Map<String, Integer> aiTotals = new LinkedHashMap<>();
            List<Map<String, Object>> aiDays = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT day, kind, count FROM ai_usage WHERE day >= ? ORDER BY day")) {
                ps.setDate(1, Date.valueOf(today.minusDays(13)));
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        aiTotals.merge(rs.getString(2), rs.getInt(3), Integer::sum);
                        aiDays.add(Map.of("day", rs.getDate(1).toString(), "kind", rs.getString(2), "count", rs.getInt(3)));
                    }
                }
            }
            out.put("aiUsageTotals14d", aiTotals);
            out.put("aiUsagePerDay", aiDays);
        }
        return out;
    }

    private static List<Map<String, Object>> top(Connection conn, String sql) throws SQLException {
        List<Map<String, Object>> out = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
            while (rs.next()) out.add(Map.of("name", rs.getString(1), "count", rs.getInt(2)));
        }
        return out;
    }
}
