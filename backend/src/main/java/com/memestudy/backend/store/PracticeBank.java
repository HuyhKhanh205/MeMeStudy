package com.memestudy.backend.store;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.memestudy.backend.ai.ExamImportService.DraftQuestion;
import com.memestudy.backend.ai.PracticeGenerator;
import com.memestudy.backend.db.DatabaseManager;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Kho câu luyện tập theo CHỦ ĐỀ TỪ VỰNG và theo THÌ / ĐIỂM NGỮ PHÁP.
 * <p>
 * Mỗi mục có kho riêng (bảng {@code practice_questions}). Kho còn ít câu thì Gemini soạn thêm và lưu lại,
 * nên những lần sau lấy ngay từ kho (không chờ AI). Câu trong kho tách riêng với ngân hàng câu của đề thi.
 */
public final class PracticeBank {

    public static final String[] DDL = {
            "CREATE TABLE IF NOT EXISTS practice_questions ( "
                    + "  id INT AUTO_INCREMENT PRIMARY KEY, "
                    + "  kind VARCHAR(10) NOT NULL, "
                    + "  sub VARCHAR(30) NOT NULL, "
                    + "  content VARCHAR(1000) NOT NULL, "
                    + "  choices VARCHAR(2000) NOT NULL, "
                    + "  correct_index INT NOT NULL, "
                    + "  explanation VARCHAR(1000) DEFAULT NULL, "
                    + "  created_at BIGINT NOT NULL, "
                    + "  KEY idx_practice_questions_sub (kind, sub) "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            // topic dạng "grammar:past_simple" dài hơn 20 ký tự
            "ALTER TABLE practice_sessions MODIFY topic VARCHAR(60) NOT NULL"
    };

    /** Kho dưới mức này thì soạn thêm (để các lượt luyện không lặp lại y nguyên). */
    private static final int TARGET_SIZE = 20;
    private static final int GENERATE_BATCH = 12;
    private static final ObjectMapper JSON = new ObjectMapper();

    /** Một mục luyện: key, tên, gợi ý cho AI. */
    public record Sub(String key, String title, String description, String hint) {
    }

    public static final List<Sub> VOCAB = List.of(
            new Sub("school", "Trường học & đồ dùng học tập", "pencil, ruler, classroom, library…",
                    "school things, classroom objects, school subjects, places in school"),
            new Sub("family", "Gia đình", "mother, brother, grandparents…", "family members, jobs at home, describing family"),
            new Sub("animals", "Động vật", "cat, elephant, zoo animals…", "pets, farm animals, wild / zoo animals, animal actions"),
            new Sub("hobbies", "Sở thích & thể thao", "swimming, drawing, football…", "hobbies, free-time activities, sports"),
            new Sub("food", "Đồ ăn & đồ uống", "rice, milk, fruit…", "food, drinks, fruit, vegetables, meals"),
            new Sub("weather", "Thời tiết & các mùa", "sunny, rainy, summer…", "weather words, seasons, temperature"),
            new Sub("body", "Cơ thể & sức khoẻ", "head, hand, headache…", "body parts, health problems, healthy habits"),
            new Sub("jobs", "Nghề nghiệp", "teacher, doctor, farmer…", "jobs and workplaces"),
            new Sub("places", "Địa điểm & giao thông", "park, hospital, by bus…", "places in town, directions, means of transport"),
            new Sub("clothes", "Quần áo & màu sắc", "T-shirt, shoes, red…", "clothes, colours, describing appearance"));

    public static final List<Sub> GRAMMAR = List.of(
            new Sub("present_simple", "Thì hiện tại đơn", "I play / She plays · thói quen, sự thật",
                    "Present simple: he/she/it + V-s/es, do/does in questions and negatives, adverbs of frequency (always, usually, every day)"),
            new Sub("present_continuous", "Thì hiện tại tiếp diễn", "I am playing · đang xảy ra",
                    "Present continuous: am/is/are + V-ing, now, at the moment, Look!/Listen!"),
            new Sub("past_simple", "Thì quá khứ đơn", "I played / went · đã xảy ra",
                    "Past simple: regular -ed, common irregular verbs, was/were, did in questions and negatives, yesterday, last week, ago"),
            new Sub("future_will", "Thì tương lai đơn (will)", "I will go · sẽ làm",
                    "Future simple with will / won't, predictions, decisions, tomorrow, next week"),
            new Sub("going_to", "Dự định (be going to)", "I'm going to visit…",
                    "be going to + V for plans and intentions"),
            new Sub("comparison", "So sánh hơn & so sánh nhất", "taller, the tallest, more beautiful",
                    "comparatives (-er than, more … than) and superlatives (the -est, the most), irregular good/better/best"),
            new Sub("modals", "Can, must, should", "can swim, must not, should rest",
                    "modal verbs can/can't for ability, must/mustn't for rules, should/shouldn't for advice"),
            new Sub("prepositions", "Giới từ nơi chốn & thời gian", "in, on, under, at 7 o'clock",
                    "prepositions of place (in, on, under, next to, behind, between) and time (in, on, at)"));

    private PracticeBank() {
    }

    public static Sub find(String kind, String key) {
        for (Sub s : "vocab".equals(kind) ? VOCAB : "grammar".equals(kind) ? GRAMMAR : List.<Sub>of()) {
            if (s.key().equals(key)) return s;
        }
        return null;
    }

    /** Danh mục cho app: { vocab: [{key,title,description,available}], grammar: [...] }. */
    public static Map<String, Object> catalog() {
        Map<String, Integer> counts = new LinkedHashMap<>();
        if (DatabaseManager.isMariaDbAvailable()) {
            try (Connection conn = DatabaseManager.getConnection();
                 PreparedStatement ps = conn.prepareStatement("SELECT kind, sub, COUNT(*) FROM practice_questions GROUP BY kind, sub");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) counts.put(rs.getString(1) + ":" + rs.getString(2), rs.getInt(3));
            } catch (Exception e) {
                System.err.println("[MariaDB] practice catalog error: " + e.getMessage());
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("vocab", rows("vocab", VOCAB, counts));
        out.put("grammar", rows("grammar", GRAMMAR, counts));
        out.put("aiAvailable", PracticeGenerator.available());
        return out;
    }

    private static List<Map<String, Object>> rows(String kind, List<Sub> subs, Map<String, Integer> counts) {
        List<Map<String, Object>> list = new ArrayList<>();
        for (Sub s : subs) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("key", s.key());
            m.put("title", s.title());
            m.put("description", s.description());
            m.put("available", counts.getOrDefault(kind + ":" + s.key(), 0));
            list.add(m);
        }
        return list;
    }

    /** Một câu trong kho. */
    public record BankQuestion(int id, String kind, String sub, String content, List<String> choices,
                               int correctIndex, String explanation) {
        /** Id lựa chọn: id * 10 + (1..4), giống quy ước ngân hàng câu chính. */
        public int choiceId(int index) {
            return id * 10 + index + 1;
        }
    }

    private static BankQuestion read(ResultSet rs) throws SQLException {
        List<String> choices;
        try {
            choices = JSON.readValue(rs.getString("choices"), new TypeReference<List<String>>() { });
        } catch (Exception e) {
            choices = List.of();
        }
        return new BankQuestion(rs.getInt("id"), rs.getString("kind"), rs.getString("sub"), rs.getString("content"),
                choices, rs.getInt("correct_index"), rs.getString("explanation"));
    }

    private static List<BankQuestion> all(Connection conn, String kind, String sub) throws SQLException {
        List<BankQuestion> out = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT * FROM practice_questions WHERE kind = ? AND sub = ? ORDER BY id")) {
            ps.setString(1, kind);
            ps.setString(2, sub);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) out.add(read(rs));
            }
        }
        return out;
    }

    public static BankQuestion byId(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT * FROM practice_questions WHERE id = ?")) {
            ps.setInt(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? read(rs) : null;
            }
        }
    }

    /**
     * Lấy {@code count} câu ngẫu nhiên của một mục; kho còn ít thì nhờ Gemini soạn thêm trước.
     * Trả list rỗng nếu kho trống và không soạn được.
     */
    public static List<BankQuestion> pick(String kind, Sub sub, int count) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection()) {
            List<BankQuestion> bank = all(conn, kind, sub.key());
            if (bank.size() < TARGET_SIZE) {
                List<String> existing = new ArrayList<>();
                for (BankQuestion b : bank) existing.add(b.content());
                List<DraftQuestion> fresh = PracticeGenerator.generate(kind, sub.title(), sub.hint(),
                        Math.max(GENERATE_BATCH, count - bank.size()), existing);
                save(conn, kind, sub.key(), fresh, existing);
                if (!fresh.isEmpty()) bank = all(conn, kind, sub.key());
            }
            List<BankQuestion> shuffled = new ArrayList<>(bank);
            Collections.shuffle(shuffled);
            return shuffled.subList(0, Math.min(count, shuffled.size()));
        }
    }

    private static void save(Connection conn, String kind, String sub, List<DraftQuestion> fresh, List<String> existing)
            throws SQLException {
        if (fresh.isEmpty()) return;
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (String e : existing) seen.add(e.trim().toLowerCase());
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO practice_questions (kind, sub, content, choices, correct_index, explanation, created_at) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?)")) {
            for (DraftQuestion d : fresh) {
                if (d.getChoices() == null || d.getChoices().size() < 2) continue;
                if (!seen.add(d.getContent().trim().toLowerCase())) continue; // trùng câu đã có
                ps.setString(1, kind);
                ps.setString(2, sub);
                ps.setString(3, d.getContent());
                try {
                    ps.setString(4, JSON.writeValueAsString(d.getChoices()));
                } catch (Exception e) {
                    continue;
                }
                ps.setInt(5, d.getCorrectIndex() == null ? 0 : d.getCorrectIndex());
                ps.setString(6, d.getExplanation());
                ps.setLong(7, System.currentTimeMillis());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
