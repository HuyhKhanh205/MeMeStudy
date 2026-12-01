package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ChoiceDto;
import com.memestudy.backend.model.QuestionDto;
import java.sql.Connection;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * Tiến độ học sinh: XP, chuỗi ngày học, bảng xếp hạng, sổ tay lỗi sai (ôn theo hộp Leitner).
 *
 * <ul>
 *   <li><b>XP</b>: mỗi câu đúng bài chính thức +10, bài ôn tập +2, luyện theo chủ đề +2,
 *       mỗi lần ôn đúng ở sổ tay lỗi sai +3.</li>
 *   <li><b>Chuỗi ngày</b>: số ngày liên tiếp (giờ Việt Nam) có nộp bài hoặc ôn lỗi sai, tính tới hôm nay
 *       (hoặc hôm qua nếu hôm nay chưa học).</li>
 *   <li><b>Sổ tay lỗi sai</b>: câu làm sai / bỏ trống vào hộp 1. Ôn đúng → lên hộp (ôn lại sau 1, 3, 7, 14 ngày),
 *       đúng ở hộp 5 → thuộc rồi. Ôn sai → về hộp 1. Chỉ hiện câu học sinh đã được xem đáp án theo cài đặt đề.</li>
 * </ul>
 */
public final class ProgressStore {

    public static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    /** Số ngày chờ trước lần ôn tiếp theo khi lên hộp 2..5. */
    private static final int[] INTERVAL_DAYS = { 0, 0, 1, 3, 7, 14 };
    private static final long DAY_MS = 24L * 3600 * 1000;
    /** Ôn sai: gặp lại sau 10 phút. */
    private static final long RETRY_MS = 10L * 60 * 1000;
    public static final int XP_PER_LEVEL = 200;

    public static final String[] DDL = {
            "CREATE TABLE IF NOT EXISTS mistake_reviews ( "
                    + "  user_id INT NOT NULL, "
                    + "  question_id INT NOT NULL, "
                    + "  box INT NOT NULL DEFAULT 1, "
                    + "  due_at BIGINT NOT NULL, "
                    + "  correct_reviews INT NOT NULL DEFAULT 0, "
                    + "  wrong_reviews INT NOT NULL DEFAULT 0, "
                    + "  last_reviewed_at BIGINT DEFAULT NULL, "
                    + "  mastered BOOLEAN NOT NULL DEFAULT FALSE, "
                    + "  PRIMARY KEY (user_id, question_id), "
                    + "  CONSTRAINT fk_mistakes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, "
                    + "  CONSTRAINT fk_mistakes_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            "CREATE TABLE IF NOT EXISTS mistake_sync ( "
                    + "  user_id INT PRIMARY KEY, "
                    + "  last_attempt_id INT NOT NULL DEFAULT 0, "
                    + "  CONSTRAINT fk_mistake_sync_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            "CREATE TABLE IF NOT EXISTS study_days ( "
                    + "  user_id INT NOT NULL, "
                    + "  day DATE NOT NULL, "
                    + "  PRIMARY KEY (user_id, day), "
                    + "  CONSTRAINT fk_study_days_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    };

    private ProgressStore() {
    }

    // ------------------------------------------------------------ XP + chuỗi ngày

    private static final String XP_SQL =
            "COALESCE((SELECT SUM(CASE WHEN a.mode = 'practice' THEN a.correct_count * 2 ELSE a.correct_count * 10 END) "
                    + " FROM attempts a WHERE a.user_id = u.id AND a.status = 'SUBMITTED'), 0) "
                    + "+ COALESCE((SELECT SUM(r.correct_reviews) * 3 FROM mistake_reviews r WHERE r.user_id = u.id), 0) "
                    + "+ COALESCE((SELECT SUM(p.correct) * 2 FROM practice_sessions p WHERE p.user_id = u.id), 0)";

    public static int xpOf(int userId) {
        if (!DatabaseManager.isMariaDbAvailable()) return 0;
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT " + XP_SQL + " FROM users u WHERE u.id = ?")) {
            ps.setInt(1, userId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getInt(1) : 0;
            }
        } catch (Exception e) {
            System.err.println("[MariaDB] xp error: " + e.getMessage());
            DatabaseManager.failIfProduction(e);
            return 0;
        }
    }

    /** Ngày (giờ VN) của chuỗi ISO lưu trong attempts.submitted_at; null nếu không đọc được. */
    static LocalDate vnDay(String iso) {
        if (iso == null || iso.isBlank()) return null;
        try {
            return Instant.parse(iso.trim()).atZone(VN).toLocalDate();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    public static int streakOf(int userId) {
        if (!DatabaseManager.isMariaDbAvailable()) return 0;
        Set<LocalDate> days = new TreeSet<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT submitted_at FROM attempts WHERE user_id = ? AND status = 'SUBMITTED'")) {
                ps.setInt(1, userId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        LocalDate d = vnDay(rs.getString(1));
                        if (d != null) days.add(d);
                    }
                }
            }
            try (PreparedStatement ps = conn.prepareStatement("SELECT day FROM study_days WHERE user_id = ?")) {
                ps.setInt(1, userId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) days.add(rs.getDate(1).toLocalDate());
                }
            }
        } catch (Exception e) {
            System.err.println("[MariaDB] streak error: " + e.getMessage());
            DatabaseManager.failIfProduction(e);
            return 0;
        }
        return streakFrom(days, LocalDate.now(VN));
    }

    /** Đếm ngày liên tiếp kết thúc ở hôm nay (hoặc hôm qua nếu hôm nay chưa học). */
    static int streakFrom(Set<LocalDate> days, LocalDate today) {
        LocalDate d = days.contains(today) ? today : today.minusDays(1);
        int n = 0;
        while (days.contains(d)) {
            n++;
            d = d.minusDays(1);
        }
        return n;
    }

    /** { xp, level, levelXp, nextLevelXp, streakDays } cho /user-data. */
    public static Map<String, Object> summary(int userId) {
        int xp = xpOf(userId);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("xp", xp);
        m.put("level", xp / XP_PER_LEVEL + 1);
        m.put("levelXp", xp % XP_PER_LEVEL);
        m.put("nextLevelXp", XP_PER_LEVEL);
        m.put("streakDays", streakOf(userId));
        return m;
    }

    /** Câu sai ở phần luyện tập → vào sổ tay (hộp 1, ôn ngay). */
    public static void addMistake(int userId, int questionId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "INSERT INTO mistake_reviews (user_id, question_id, box, due_at) VALUES (?, ?, 1, ?) "
                             + "ON DUPLICATE KEY UPDATE box = 1, due_at = VALUES(due_at), mastered = FALSE")) {
            ps.setInt(1, userId);
            ps.setInt(2, questionId);
            ps.setLong(3, System.currentTimeMillis());
            ps.executeUpdate();
        }
    }

    static void markStudyDay(Connection conn, int userId) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("INSERT IGNORE INTO study_days (user_id, day) VALUES (?, ?)")) {
            ps.setInt(1, userId);
            ps.setDate(2, Date.valueOf(LocalDate.now(VN)));
            ps.executeUpdate();
        }
    }

    // ------------------------------------------------------------ Bảng xếp hạng

    /**
     * Bảng xếp hạng học sinh theo XP.
     *
     * @param viewerId người xem (đánh dấu "isMe", lấy lớp khi scope = class)
     * @param scope    "class" (bạn cùng lớp) hoặc "all"
     * @param week     true = chỉ tính XP 7 ngày gần nhất
     * @param classId  giáo viên xem một lớp cụ thể (có thể null)
     */
    public static Map<String, Object> leaderboard(int viewerId, String scope, boolean week, Integer classId)
            throws SQLException {
        boolean byClass = "class".equalsIgnoreCase(scope) || classId != null;
        String since = week ? Instant.now().minusMillis(7 * DAY_MS).toString() : "";
        String xpExpr = week
                ? "COALESCE((SELECT SUM(CASE WHEN a.mode = 'practice' THEN a.correct_count * 2 ELSE a.correct_count * 10 END) "
                        + " FROM attempts a WHERE a.user_id = u.id AND a.status = 'SUBMITTED' AND a.submitted_at >= ?), 0) "
                        + "+ COALESCE((SELECT SUM(r.correct_reviews) * 3 FROM mistake_reviews r WHERE r.user_id = u.id "
                        + " AND r.last_reviewed_at >= ?), 0) "
                        + "+ COALESCE((SELECT SUM(p.correct) * 2 FROM practice_sessions p WHERE p.user_id = u.id "
                        + " AND p.created_at >= ?), 0)"
                : XP_SQL;
        String where = "u.role = 'USER'";
        boolean noClass = false;
        if (byClass) {
            if (classId != null) {
                where += " AND u.id IN (SELECT m.user_id FROM class_members m WHERE m.class_id = ?)";
            } else {
                where += " AND u.id IN (SELECT m2.user_id FROM class_members m1 JOIN class_members m2 "
                        + "ON m2.class_id = m1.class_id WHERE m1.user_id = ?)";
            }
        }
        List<Map<String, Object>> all = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            if (byClass && classId == null) {
                try (PreparedStatement ps = conn.prepareStatement("SELECT 1 FROM class_members WHERE user_id = ? LIMIT 1")) {
                    ps.setInt(1, viewerId);
                    try (ResultSet rs = ps.executeQuery()) {
                        noClass = !rs.next();
                    }
                }
                if (noClass) where = "u.role = 'USER'"; // chưa vào lớp nào → xem cả trường
            }
            String sql = "SELECT u.id, u.full_name, u.class_name, " + xpExpr + " AS xp FROM users u WHERE " + where
                    + " ORDER BY xp DESC, u.full_name";
            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                int i = 1;
                if (week) {
                    ps.setString(i++, since);
                    ps.setLong(i++, System.currentTimeMillis() - 7 * DAY_MS);
                    ps.setLong(i++, System.currentTimeMillis() - 7 * DAY_MS);
                }
                if (byClass && !noClass) ps.setInt(i, classId != null ? classId : viewerId);
                try (ResultSet rs = ps.executeQuery()) {
                    int rank = 0;
                    int prevXp = Integer.MIN_VALUE;
                    int position = 0;
                    while (rs.next()) {
                        position++;
                        int xp = rs.getInt("xp");
                        if (xp != prevXp) rank = position; // đồng điểm thì đồng hạng
                        prevXp = xp;
                        Map<String, Object> e = new LinkedHashMap<>();
                        e.put("rank", rank);
                        e.put("userId", rs.getInt("id"));
                        e.put("fullName", rs.getString("full_name"));
                        e.put("className", rs.getString("class_name"));
                        e.put("xp", xp);
                        e.put("isMe", rs.getInt("id") == viewerId);
                        all.add(e);
                    }
                }
            }
        }
        Map<String, Object> me = all.stream().filter(e -> Boolean.TRUE.equals(e.get("isMe"))).findFirst().orElse(null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("scope", byClass && !noClass ? "class" : "all");
        out.put("period", week ? "week" : "all");
        out.put("noClass", noClass);
        out.put("total", all.size());
        out.put("entries", all.subList(0, Math.min(20, all.size())));
        out.put("me", me);
        return out;
    }

    // ------------------------------------------------------------ Sổ tay lỗi sai

    /** Đưa câu sai / bỏ trống ở các bài nộp mới vào sổ (hộp 1, ôn ngay). */
    private static void sync(Connection conn, int userId, long now) throws SQLException {
        int last = 0;
        try (PreparedStatement ps = conn.prepareStatement("SELECT last_attempt_id FROM mistake_sync WHERE user_id = ?")) {
            ps.setInt(1, userId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) last = rs.getInt(1);
            }
        }
        int max = last;
        try (PreparedStatement ps = conn.prepareStatement("SELECT COALESCE(MAX(id), 0) FROM attempts WHERE user_id = ?")) {
            ps.setInt(1, userId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) max = Math.max(max, rs.getInt(1));
            }
        }
        if (max == last) return;
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO mistake_reviews (user_id, question_id, box, due_at) "
                        + "SELECT DISTINCT a.user_id, aa.question_id, 1, ? FROM attempt_answers aa "
                        + "JOIN attempts a ON a.id = aa.attempt_id "
                        + "WHERE a.user_id = ? AND a.id > ? AND a.id <= ? AND aa.is_correct = 0 "
                        + "ON DUPLICATE KEY UPDATE box = 1, due_at = VALUES(due_at), mastered = FALSE")) {
            ps.setLong(1, now);
            ps.setInt(2, userId);
            ps.setInt(3, last);
            ps.setInt(4, max);
            ps.executeUpdate();
        }
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO mistake_sync (user_id, last_attempt_id) VALUES (?, ?) "
                        + "ON DUPLICATE KEY UPDATE last_attempt_id = VALUES(last_attempt_id)")) {
            ps.setInt(1, userId);
            ps.setInt(2, max);
            ps.executeUpdate();
        }
    }

    private static Set<Integer> reviewable(int userId, List<QuestionDto> all) {
        List<Integer> examIds = new ArrayList<>();
        try {
            for (Map<String, Object> e : InMemoryStore.listExams()) examIds.add((Integer) e.get("id"));
        } catch (Exception e) {
            return new HashSet<>();
        }
        return StudentView.reviewableQuestionIds(userId, all, examIds);
    }

    private static Map<String, Object> questionMap(QuestionDto q) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", q.getId());
        m.put("examId", q.getExamId());
        m.put("type", q.getType());
        m.put("content", q.getContent());
        List<Map<String, Object>> choices = new ArrayList<>();
        if (q.getChoices() != null) {
            for (ChoiceDto c : q.getChoices()) {
                Map<String, Object> cm = new LinkedHashMap<>();
                cm.put("id", c.getId());
                cm.put("content", c.getContent());
                choices.add(cm);
            }
        }
        m.put("choices", choices);
        m.put("answerType", q.getAnswerType());
        m.put("acceptedAnswer", q.isShortAnswer() ? q.getAnswerText() : null);
        m.put("correctChoiceId", q.isShortAnswer() ? null : q.getCorrectChoiceId());
        m.put("explanation", q.getExplanation());
        m.put("imageUrl", q.getImageUrl());
        m.put("audioUrl", q.getAudioUrl());
        return m;
    }

    /**
     * Sổ tay lỗi sai: số câu theo hộp, câu đến hạn ôn (tối đa 20, kèm đáp án và lời giải).
     * Câu thuộc đề chưa cho xem lại không hiện (tính vào lockedCount).
     */
    public static Map<String, Object> mistakes(int userId) throws SQLException {
        long now = System.currentTimeMillis();
        List<QuestionDto> all = InMemoryStore.getQuestions();
        Map<Integer, QuestionDto> byId = new HashMap<>();
        for (QuestionDto q : all) byId.put(q.getId(), q);
        Set<Integer> allowed = reviewable(userId, all);

        int[] boxes = new int[6];
        int mastered = 0;
        int locked = 0;
        Long nextDue = null;
        List<Map<String, Object>> due = new ArrayList<>();
        try (Connection conn = DatabaseManager.getConnection()) {
            sync(conn, userId, now);
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT question_id, box, due_at, mastered, correct_reviews, wrong_reviews FROM mistake_reviews "
                            + "WHERE user_id = ? ORDER BY due_at, question_id")) {
                ps.setInt(1, userId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        int qid = rs.getInt(1);
                        QuestionDto q = byId.get(qid);
                        if (q == null) continue;
                        if (rs.getBoolean(4)) {
                            mastered++;
                            continue;
                        }
                        if (!allowed.contains(qid)) {
                            locked++;
                            continue;
                        }
                        int box = Math.max(1, Math.min(5, rs.getInt(2)));
                        boxes[box]++;
                        long dueAt = rs.getLong(3);
                        if (dueAt <= now) {
                            if (due.size() < 20) {
                                Map<String, Object> item = new LinkedHashMap<>();
                                item.put("questionId", qid);
                                item.put("box", box);
                                item.put("wrongReviews", rs.getInt(6));
                                item.put("question", questionMap(q));
                                due.add(item);
                            }
                        } else if (nextDue == null || dueAt < nextDue) {
                            nextDue = dueAt;
                        }
                    }
                }
            }
        }
        int active = boxes[1] + boxes[2] + boxes[3] + boxes[4] + boxes[5];
        int dueCount = 0;
        // dueCount thật (danh sách due bị giới hạn 20)
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT question_id FROM mistake_reviews WHERE user_id = ? AND mastered = FALSE AND due_at <= ?")) {
            ps.setInt(1, userId);
            ps.setLong(2, now);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    if (allowed.contains(rs.getInt(1)) && byId.containsKey(rs.getInt(1))) dueCount++;
                }
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dueCount", dueCount);
        out.put("activeCount", active);
        out.put("masteredCount", mastered);
        out.put("lockedCount", locked);
        out.put("boxes", List.of(boxes[1], boxes[2], boxes[3], boxes[4], boxes[5]));
        out.put("nextDueAt", nextDue);
        out.put("due", due);
        return out;
    }

    /**
     * Ôn một câu trong sổ. null nếu câu không có trong sổ hoặc chưa được xem đáp án.
     *
     * @return { correct, correctChoiceId, explanation, box, mastered, nextDueAt, xpGained }
     */
    public static Map<String, Object> review(int userId, int questionId, Integer choiceId) throws SQLException {
        return review(userId, questionId, choiceId, null);
    }

    public static Map<String, Object> review(int userId, int questionId, Integer choiceId, String answerText)
            throws SQLException {
        List<QuestionDto> all = InMemoryStore.getQuestions();
        QuestionDto q = all.stream().filter(x -> x.getId() == questionId).findFirst().orElse(null);
        if (q == null || !reviewable(userId, all).contains(questionId)) return null;
        long now = System.currentTimeMillis();
        try (Connection conn = DatabaseManager.getConnection()) {
            int box;
            boolean mastered;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT box, mastered FROM mistake_reviews WHERE user_id = ? AND question_id = ?")) {
                ps.setInt(1, userId);
                ps.setInt(2, questionId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) return null;
                    box = Math.max(1, Math.min(5, rs.getInt(1)));
                    mastered = rs.getBoolean(2);
                }
            }
            if (mastered) return null;
            boolean correct;
            String feedback = null;
            if (q.isShortAnswer()) {
                com.memestudy.backend.ai.ShortAnswerGrader.Grade g = com.memestudy.backend.ai.ShortAnswerGrader.grade(
                        new com.memestudy.backend.ai.ShortAnswerGrader.Item(q.getContent(), q.getAnswerText(), answerText));
                correct = g.correct();
                feedback = g.feedback();
            } else {
                correct = choiceId != null && choiceId.equals(q.getCorrectChoiceId());
            }
            long dueAt;
            if (correct && box == 5) {
                mastered = true;
                dueAt = now;
            } else if (correct) {
                box++;
                dueAt = now + INTERVAL_DAYS[box] * DAY_MS;
            } else {
                box = 1;
                dueAt = now + RETRY_MS;
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "UPDATE mistake_reviews SET box = ?, due_at = ?, mastered = ?, last_reviewed_at = ?, "
                            + (correct ? "correct_reviews = correct_reviews + 1" : "wrong_reviews = wrong_reviews + 1")
                            + " WHERE user_id = ? AND question_id = ?")) {
                ps.setInt(1, box);
                ps.setLong(2, dueAt);
                ps.setBoolean(3, mastered);
                ps.setLong(4, now);
                ps.setInt(5, userId);
                ps.setInt(6, questionId);
                ps.executeUpdate();
            }
            markStudyDay(conn, userId);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("correct", correct);
            out.put("correctChoiceId", q.isShortAnswer() ? null : q.getCorrectChoiceId());
            out.put("acceptedAnswer", q.isShortAnswer() ? q.getAnswerText() : null);
            out.put("feedback", feedback);
            out.put("explanation", q.getExplanation());
            out.put("box", box);
            out.put("mastered", mastered);
            out.put("nextDueAt", mastered ? null : dueAt);
            out.put("xpGained", correct ? 3 : 0);
            return out;
        }
    }
}
