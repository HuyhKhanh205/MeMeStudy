package com.memestudy.backend.store;

import com.memestudy.backend.ai.ShortAnswerGrader;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ChoiceDto;
import com.memestudy.backend.model.QuestionDto;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Ôn tập nhanh / luyện theo chủ đề: phiên luyện tập ngắn (mặc định 10 câu) chấm NGAY từng câu.
 * <ul>
 *   <li>Lấy câu từ bài của các vòng thi (vốn được ôn tập tự do) và từ những đề học sinh đã được xem lại —
 *       không lấy câu của đề giáo viên chưa cho xem đáp án.</li>
 *   <li>Chủ đề: {@code vocab} (từ vựng), {@code grammar} (ngữ pháp), {@code listening} (nghe), {@code image} (hình),
 *       {@code short} (tự luận ngắn), {@code mixed} (trộn ngẫu nhiên).</li>
 *   <li>Câu sai tự vào sổ tay lỗi sai; xong phiên được +2 XP mỗi câu đúng (bảng {@code practice_sessions}).</li>
 * </ul>
 * Phiên đang làm giữ trong bộ nhớ (tối đa 2 giờ); khởi động lại backend thì phiên dở bị huỷ.
 */
public final class PracticeStore {

    public static final String DDL = "CREATE TABLE IF NOT EXISTS practice_sessions ( "
            + "  id INT AUTO_INCREMENT PRIMARY KEY, "
            + "  user_id INT NOT NULL, "
            + "  topic VARCHAR(20) NOT NULL, "
            + "  total INT NOT NULL, "
            + "  correct INT NOT NULL, "
            + "  created_at BIGINT NOT NULL, "
            + "  CONSTRAINT fk_practice_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE "
            + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

    public static final int XP_PER_CORRECT = 2;
    private static final long TTL_MS = 2L * 3600 * 1000;
    private static final int MAX_COUNT = 20;

    /** Dấu hiệu câu ngữ pháp: chỗ trống, chia động từ, chọn dạng đúng, thì... */
    private static final Pattern GRAMMAR = Pattern.compile(
            "_{2,}|…|\\.\\.\\.|\\b(correct form|form of|tense|verb|grammar|plural|singular|is/are|am/is/are|"
                    + "do/does|was/were|has/have|a/an)\\b|chia động từ|dạng đúng|ngữ pháp|thì ",
            Pattern.CASE_INSENSITIVE);

    public static final Map<String, String> TOPICS = new LinkedHashMap<>();

    static {
        TOPICS.put("vocab", "Từ vựng");
        TOPICS.put("grammar", "Ngữ pháp");
        TOPICS.put("listening", "Nghe");
        TOPICS.put("image", "Hình ảnh");
        TOPICS.put("short", "Tự luận ngắn");
        TOPICS.put("mixed", "Ôn nhanh");
    }

    private static final class Session {
        final int userId;
        final String topic;
        final List<Integer> questionIds;
        final Map<Integer, Boolean> results = new LinkedHashMap<>();
        final long createdAt = System.currentTimeMillis();

        Session(int userId, String topic, List<Integer> questionIds) {
            this.userId = userId;
            this.topic = topic;
            this.questionIds = questionIds;
        }
    }

    private static final Map<String, Session> SESSIONS = new ConcurrentHashMap<>();

    private PracticeStore() {
    }

    private static void purge() {
        long now = System.currentTimeMillis();
        SESSIONS.entrySet().removeIf(e -> now - e.getValue().createdAt > TTL_MS);
    }

    /** Câu học sinh được luyện: câu của bài vòng thi + câu của đề đã được xem lại. */
    static List<QuestionDto> pool(int userId, List<QuestionDto> all) {
        Set<Integer> roundExams = new HashSet<>();
        List<Integer> examIds = new ArrayList<>();
        try {
            for (Map<String, Object> e : InMemoryStore.listExams()) {
                int id = (Integer) e.get("id");
                examIds.add(id);
                if (((Integer) e.get("order")) > 0) roundExams.add(id);
            }
        } catch (Exception e) {
            return List.of();
        }
        Set<Integer> reviewable = StudentView.reviewableQuestionIds(userId, all, examIds);
        Set<Integer> blocked = ClassStore.blockedExams(userId);
        List<QuestionDto> out = new ArrayList<>();
        for (QuestionDto q : all) {
            Integer ex = q.getExamId();
            if (ex == null || blocked.contains(ex)) continue;
            if (roundExams.contains(ex) || reviewable.contains(q.getId())) out.add(q);
        }
        return out;
    }

    static boolean matches(QuestionDto q, String topic) {
        String type = q.getType() == null ? "TEXT" : q.getType().toUpperCase();
        return switch (topic) {
            case "listening" -> "LISTENING".equals(type);
            case "image" -> "IMAGE".equals(type);
            case "short" -> q.isShortAnswer();
            case "grammar" -> "TEXT".equals(type) && GRAMMAR.matcher(q.getContent()).find();
            case "vocab" -> "TEXT".equals(type) && !GRAMMAR.matcher(q.getContent()).find();
            default -> true;
        };
    }

    /** Câu hỏi gửi cho học sinh làm (không có đáp án). */
    static Map<String, Object> publicQuestion(QuestionDto q) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", q.getId());
        m.put("examId", q.getExamId());
        m.put("type", q.getType());
        m.put("answerType", q.getAnswerType());
        m.put("content", q.getContent());
        List<Map<String, Object>> choices = new ArrayList<>();
        if (q.getChoices() != null && !q.isShortAnswer()) {
            for (ChoiceDto c : q.getChoices()) {
                Map<String, Object> cm = new LinkedHashMap<>();
                cm.put("id", c.getId());
                cm.put("content", c.getContent());
                choices.add(cm);
            }
        }
        m.put("choices", choices);
        m.put("imageUrl", q.getImageUrl());
        m.put("audioUrl", q.getAudioUrl());
        return m;
    }

    /**
     * Bắt đầu phiên luyện tập. null nếu chủ đề không hợp lệ.
     *
     * @return { sessionId, topic, title, available, questions: [...] } — questions rỗng nếu chưa có câu phù hợp
     */
    /**
     * Luyện một CHỦ ĐỀ TỪ VỰNG / MỘT THÌ (topic = vocab | grammar, sub = key trong PracticeBank): lấy câu từ kho
     * riêng của mục đó (Gemini soạn thêm khi kho còn ít). Câu trong kho mang id ÂM để không trùng ngân hàng câu chính.
     */
    public static Map<String, Object> start(int userId, String topic, String sub, int count) throws SQLException {
        if (sub == null || sub.isBlank() || !("vocab".equals(topic) || "grammar".equals(topic))) {
            return start(userId, topic, count);
        }
        PracticeBank.Sub item = PracticeBank.find(topic, sub);
        if (item == null) return null;
        purge();
        int n = Math.max(1, Math.min(MAX_COUNT, count));
        List<PracticeBank.BankQuestion> picked = PracticeBank.pick(topic, item, n);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("topic", topic);
        out.put("sub", sub);
        out.put("title", item.title());
        out.put("available", picked.size());
        List<Map<String, Object>> qs = new ArrayList<>();
        List<Integer> ids = new ArrayList<>();
        for (PracticeBank.BankQuestion b : picked) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", -b.id());
            m.put("examId", null);
            m.put("type", "TEXT");
            m.put("answerType", "CHOICE");
            m.put("content", b.content());
            List<Map<String, Object>> choices = new ArrayList<>();
            for (int i = 0; i < b.choices().size(); i++) {
                Map<String, Object> cm = new LinkedHashMap<>();
                cm.put("id", b.choiceId(i));
                cm.put("content", b.choices().get(i));
                choices.add(cm);
            }
            m.put("choices", choices);
            m.put("imageUrl", null);
            m.put("audioUrl", null);
            qs.add(m);
            ids.add(-b.id());
        }
        out.put("questions", qs);
        if (ids.isEmpty()) {
            out.put("sessionId", null);
        } else {
            SESSIONS.entrySet().removeIf(e -> e.getValue().userId == userId);
            String id = UUID.randomUUID().toString();
            SESSIONS.put(id, new Session(userId, topic + ":" + sub, ids));
            out.put("sessionId", id);
        }
        return out;
    }

    public static Map<String, Object> start(int userId, String topic, int count) {
        String t = topic == null ? "mixed" : topic.toLowerCase();
        if (!TOPICS.containsKey(t)) return null;
        purge();
        List<QuestionDto> pool = new ArrayList<>();
        List<QuestionDto> available = pool(userId, InMemoryStore.getQuestions());
        for (QuestionDto q : available) if (matches(q, t)) pool.add(q);
        // Từ vựng / ngữ pháp phân loại theo nội dung: quá ít câu thì lấy thêm câu chữ khác
        if (pool.size() < 3 && ("vocab".equals(t) || "grammar".equals(t))) {
            for (QuestionDto q : available) {
                if (!pool.contains(q) && "TEXT".equalsIgnoreCase(q.getType())) pool.add(q);
            }
        }
        Collections.shuffle(pool);
        int n = Math.max(1, Math.min(MAX_COUNT, count));
        List<QuestionDto> picked = pool.subList(0, Math.min(n, pool.size()));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("topic", t);
        out.put("title", TOPICS.get(t));
        out.put("available", pool.size());
        List<Map<String, Object>> qs = new ArrayList<>();
        List<Integer> ids = new ArrayList<>();
        for (QuestionDto q : picked) {
            qs.add(publicQuestion(q));
            ids.add(q.getId());
        }
        out.put("questions", qs);
        if (!ids.isEmpty()) {
            // Mỗi học sinh chỉ giữ một phiên dở
            SESSIONS.entrySet().removeIf(e -> e.getValue().userId == userId);
            String id = UUID.randomUUID().toString();
            SESSIONS.put(id, new Session(userId, t, ids));
            out.put("sessionId", id);
        } else {
            out.put("sessionId", null);
        }
        return out;
    }

    /** Lỗi khi chấm (phiên không có / câu không thuộc phiên / đã trả lời). */
    public static final class PracticeException extends RuntimeException {
        private final int status;

        PracticeException(int status, String message) {
            super(message);
            this.status = status;
        }

        public int getStatus() {
            return status;
        }
    }

    private static Session sessionOf(int userId, String sessionId) {
        Session s = sessionId == null ? null : SESSIONS.get(sessionId);
        if (s == null || s.userId != userId) {
            throw new PracticeException(404, "Phiên luyện tập đã hết hạn. Bắt đầu lại nhé!");
        }
        return s;
    }

    /**
     * Chấm một câu của phiên.
     *
     * @return { correct, correctChoiceId, acceptedAnswer, explanation, feedback }
     */
    public static Map<String, Object> answer(int userId, String sessionId, int questionId, Integer choiceId,
                                             String answerText) throws SQLException {
        Session s = sessionOf(userId, sessionId);
        if (!s.questionIds.contains(questionId)) throw new PracticeException(400, "Câu này không thuộc phiên luyện tập.");
        synchronized (s) {
            if (s.results.containsKey(questionId)) throw new PracticeException(409, "Câu này đã trả lời rồi.");
            if (questionId < 0) {
                // Câu trong kho luyện theo chủ đề / thì
                PracticeBank.BankQuestion b = PracticeBank.byId(-questionId);
                if (b == null) throw new PracticeException(404, "Không tìm thấy câu hỏi.");
                boolean ok = choiceId != null && choiceId == b.choiceId(b.correctIndex());
                s.results.put(questionId, ok);
                Map<String, Object> out = new LinkedHashMap<>();
                out.put("correct", ok);
                out.put("correctChoiceId", b.choiceId(b.correctIndex()));
                out.put("acceptedAnswer", null);
                out.put("explanation", b.explanation());
                out.put("feedback", null);
                return out;
            }
            QuestionDto q = InMemoryStore.findQuestionById(questionId);
            if (q == null) throw new PracticeException(404, "Không tìm thấy câu hỏi.");
            boolean correct;
            String feedback = null;
            if (q.isShortAnswer()) {
                ShortAnswerGrader.Grade g = ShortAnswerGrader.grade(
                        new ShortAnswerGrader.Item(q.getContent(), q.getAnswerText(), answerText));
                correct = g.correct();
                feedback = g.feedback();
            } else {
                correct = choiceId != null && choiceId.equals(q.getCorrectChoiceId());
            }
            s.results.put(questionId, correct);
            if (!correct && DatabaseManager.isMariaDbAvailable()) ProgressStore.addMistake(userId, questionId);

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("correct", correct);
            out.put("correctChoiceId", q.isShortAnswer() ? null : q.getCorrectChoiceId());
            out.put("acceptedAnswer", q.isShortAnswer() ? q.getAnswerText() : null);
            out.put("explanation", q.getExplanation());
            out.put("feedback", feedback);
            return out;
        }
    }

    /**
     * Kết thúc phiên: lưu kết quả (để tính XP / chuỗi ngày), trả tổng kết.
     *
     * @return { topic, total, answered, correct, xpGained }
     */
    public static Map<String, Object> finish(int userId, String sessionId) throws SQLException {
        Session s = sessionOf(userId, sessionId);
        SESSIONS.remove(sessionId);
        int correct = (int) s.results.values().stream().filter(Boolean::booleanValue).count();
        int answered = s.results.size();
        if (answered > 0 && DatabaseManager.isMariaDbAvailable()) {
            try (Connection conn = DatabaseManager.getConnection()) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT INTO practice_sessions (user_id, topic, total, correct, created_at) VALUES (?, ?, ?, ?, ?)")) {
                    ps.setInt(1, userId);
                    ps.setString(2, s.topic);
                    ps.setInt(3, answered);
                    ps.setInt(4, correct);
                    ps.setLong(5, System.currentTimeMillis());
                    ps.executeUpdate();
                }
                ProgressStore.markStudyDay(conn, userId);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("topic", s.topic);
        out.put("total", s.questionIds.size());
        out.put("answered", answered);
        out.put("correct", correct);
        out.put("xpGained", correct * XP_PER_CORRECT);
        return out;
    }

    /** Số câu luyện được theo từng chủ đề (để app hiện / ẩn chủ đề). */
    public static Map<String, Integer> topicCounts(int userId) {
        List<QuestionDto> available = pool(userId, InMemoryStore.getQuestions());
        Map<String, Integer> out = new LinkedHashMap<>();
        for (String t : TOPICS.keySet()) {
            int n = 0;
            for (QuestionDto q : available) if (matches(q, t)) n++;
            out.put(t, n);
        }
        return out;
    }
}
