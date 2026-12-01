package com.memestudy.backend.ai;

import com.google.genai.types.Content;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.HttpOptions;
import com.google.genai.types.Part;
import com.google.genai.types.ThinkingConfig;
import com.google.genai.types.ThinkingLevel;
import com.memestudy.backend.ai.ExamImportService.DraftQuestion;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Gemini soạn câu luyện tập cho MỘT chủ đề từ vựng hoặc MỘT điểm ngữ pháp (vd "Thì hiện tại đơn").
 * Dùng model nhẹ, nhanh ({@code GEMINI_PRACTICE_MODEL}, mặc định gemini-3.5-flash-lite) và cùng bộ làm sạch
 * với tính năng soạn đề. Câu soạn xong được lưu vào kho để dùng lại (xem PracticeBank).
 */
public final class PracticeGenerator {

    private static final long DEADLINE_MS = 30_000;
    private static final ExecutorService POOL = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "practice-generator");
        t.setDaemon(true);
        return t;
    });

    private static final String PROMPT = String.join("\n",
            "Bạn là giáo viên tiếng Anh tiểu học Việt Nam (lớp 3–5), soạn câu luyện tập cho ứng dụng MeMeStudy.",
            "Soạn câu TRẮC NGHIỆM tiếng Anh, mỗi câu đúng 4 lựa chọn, chỉ 1 đáp án đúng.",
            "Quy tắc:",
            "- Bám SÁT chủ đề / điểm ngữ pháp được yêu cầu; mọi câu đều luyện đúng phần đó.",
            "- Từ vựng: hỏi nghĩa từ, chọn từ đúng với mô tả / tranh tả bằng lời, chọn từ khác loại, điền từ vào câu ngắn.",
            "- Ngữ pháp: điền vào chỗ trống (dùng ____), chọn dạng đúng của động từ, chọn câu đúng, nhận ra dấu hiệu của thì.",
            "- Từ ngữ đơn giản, câu ngắn, hợp với trẻ em; không lặp lại câu đã có (danh sách bên dưới).",
            "- Vị trí đáp án đúng phân bố đều; không có lựa chọn kiểu \"cả A và B\".",
            "- Không viết số thứ tự câu, không viết A./B./C./D. trước lựa chọn. correctIndex tính từ 0.",
            "- explanation: 1–2 câu tiếng Việt dễ hiểu (với ngữ pháp: nêu quy tắc / dấu hiệu nhận biết).",
            "- answerFromDocument luôn là false; listeningText luôn là chuỗi rỗng.",
            "- title: tên ngắn bằng tiếng Việt của chủ đề.");

    private PracticeGenerator() {
    }

    public static boolean available() {
        return AiExplainService.geminiKey() != null;
    }

    /**
     * Soạn {@code count} câu. Trả list rỗng nếu không có Gemini, lỗi hoặc quá 30 giây.
     *
     * @param kind     "vocab" | "grammar"
     * @param title    tên chủ đề / điểm ngữ pháp, vd "Động vật", "Thì hiện tại đơn (Present Simple)"
     * @param hint     gợi ý nội dung (từ vựng nên có / cách dùng)
     * @param existing nội dung các câu đã có trong kho (để tránh lặp)
     */
    @SuppressWarnings("unchecked")
    public static List<DraftQuestion> generate(String kind, String title, String hint, int count, List<String> existing) {
        if (!available()) return List.of();
        StringBuilder ask = new StringBuilder();
        ask.append("vocab".equals(kind) ? "Chủ đề TỪ VỰNG: " : "Điểm NGỮ PHÁP: ").append(title).append('\n');
        if (hint != null && !hint.isBlank()) ask.append("Nội dung nên có: ").append(hint).append('\n');
        ask.append("Số câu cần soạn: đúng ").append(count).append(" câu.\n");
        if (!existing.isEmpty()) {
            ask.append("\nCác câu ĐÃ CÓ (không lặp lại):\n");
            for (String e : existing.subList(0, Math.min(40, existing.size()))) ask.append("- ").append(e).append('\n');
        }
        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(PROMPT)))
                .responseMimeType("application/json")
                .responseJsonSchema(ExamImportService.responseSchema())
                .temperature(0.8f)
                .thinkingConfig(ThinkingConfig.builder().thinkingLevel(new ThinkingLevel(ThinkingLevel.Known.MINIMAL)).build())
                .httpOptions(HttpOptions.builder().timeout((int) DEADLINE_MS).build())
                .build();
        String model = AiExplainService.envOrDefault("GEMINI_PRACTICE_MODEL", ShortAnswerGrader.DEFAULT_GRADER_MODEL);
        Future<List<DraftQuestion>> f = POOL.submit(() -> {
            com.memestudy.backend.store.AiUsage.record(com.memestudy.backend.store.AiUsage.PRACTICE);
            long t = System.currentTimeMillis();
            String raw = AiExplainService.getGeminiClient().models
                    .generateContent(model, Content.fromParts(Part.fromText(ask.toString())), config).text();
            Map<String, Object> result = ExamImportService.normalize(raw, true);
            List<DraftQuestion> qs = (List<DraftQuestion>) result.get("questions");
            System.out.println("[AI] Gemini soạn " + qs.size() + " câu luyện \"" + title + "\" trong "
                    + (System.currentTimeMillis() - t) + " ms");
            return qs;
        });
        try {
            return f.get(DEADLINE_MS, TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.TimeoutException e) {
            f.cancel(true);
            System.err.println("[AI] Gemini soạn câu luyện quá " + DEADLINE_MS / 1000 + " giây");
        } catch (Exception e) {
            System.err.println("[AI] Gemini soạn câu luyện lỗi: " + e.getMessage());
        }
        return List.of();
    }
}
