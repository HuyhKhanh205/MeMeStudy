package com.memestudy.backend.store;

import com.memestudy.backend.model.AttemptResultDto;
import com.memestudy.backend.model.QuestionDto;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Những gì HỌC SINH được thấy, theo cài đặt đề của giáo viên (máy chủ quyết định, không tin app):
 * <ul>
 *   <li>điểm chỉ gửi khi đã tới lúc xem điểm; chưa tới thì che (scoreHidden);</li>
 *   <li>đáp án đúng / lời giải chỉ gửi cho câu hỏi thuộc đề học sinh ĐÃ NỘP và đã tới lúc xem lại;</li>
 *   <li>đề đang ẩn không hiện ở danh sách (trừ khi học sinh đã có bài làm — để còn trong lịch sử).</li>
 * </ul>
 */
public final class StudentView {

    private StudentView() {
    }

    /** Che điểm / bài xem lại của một kết quả theo cài đặt đề. Trả bản sao, không sửa bản gốc. */
    public static AttemptResultDto mask(AttemptResultDto r, ExamSettingsStore.Settings st, long now) {
        AttemptResultDto c = r.copy();
        if (!st.scoreVisible(now)) {
            c.setScore(0);
            c.setCorrectCount(0);
            c.setReview(null);
            c.setScoreHidden(true);
            c.setReviewHidden(true);
            c.setScoreAvailableAt(ExamSettingsStore.iso(st.scoreAvailableAt()));
            c.setReviewAvailableAt(ExamSettingsStore.iso(st.reviewAvailableAt()));
        } else if (!st.reviewVisible(now)) {
            c.setReview(null);
            c.setReviewHidden(true);
            c.setReviewAvailableAt(ExamSettingsStore.iso(st.reviewAvailableAt()));
        }
        return c;
    }

    public static List<AttemptResultDto> maskAll(List<AttemptResultDto> results) {
        Map<Integer, ExamSettingsStore.Settings> all = ExamSettingsStore.all();
        long now = System.currentTimeMillis();
        List<AttemptResultDto> out = new ArrayList<>();
        for (AttemptResultDto r : results) {
            int examId = r.getExamId() == null ? 0 : r.getExamId();
            out.add(mask(r, ExamSettingsStore.of(all, examId), now));
        }
        return out;
    }

    /**
     * Id các câu hỏi học sinh được xem đáp án: câu của những đề học sinh đã nộp (chính thức hoặc ôn tập)
     * và cài đặt đề cho phép xem lại lúc này. (Bài mẫu dùng chung bộ câu → được xem nếu MỘT trong các đề dùng
     * bộ câu đó thoả điều kiện.)
     */
    public static Set<Integer> reviewableQuestionIds(int userId, List<QuestionDto> allQuestions,
                                                     List<Integer> examIds) {
        Map<Integer, ExamSettingsStore.Settings> settings = ExamSettingsStore.all();
        long now = System.currentTimeMillis();
        Set<Integer> submitted = new HashSet<>();
        for (AttemptResultDto a : InMemoryStore.getResultsForUser(userId)) {
            if (a.getExamId() != null) submitted.add(a.getExamId());
        }
        Set<Integer> ids = new HashSet<>();
        for (int examId : examIds) {
            if (!submitted.contains(examId)) continue;
            if (!ExamSettingsStore.of(settings, examId).reviewVisible(now)) continue;
            for (QuestionDto q : InMemoryStore.questionsForExam(allQuestions, examId)) ids.add(q.getId());
        }
        return ids;
    }

    /** Học sinh có được xem đáp án / lời giải của câu này không (dùng cho AI giải thích). */
    public static boolean canReviewQuestion(int userId, int questionId) {
        List<Integer> examIds = new ArrayList<>();
        try {
            for (Map<String, Object> e : InMemoryStore.listExams()) examIds.add((Integer) e.get("id"));
        } catch (Exception e) {
            return false;
        }
        return reviewableQuestionIds(userId, InMemoryStore.getQuestions(), examIds).contains(questionId);
    }

    /** Bộ câu hỏi gửi cho học sinh: câu chưa được xem lại thì bỏ đáp án đúng + lời giải. */
    public static List<QuestionDto> questionsFor(int userId, List<Integer> examIds) {
        List<QuestionDto> all = InMemoryStore.getQuestions();
        Set<Integer> allowed = reviewableQuestionIds(userId, all, examIds);
        List<QuestionDto> out = new ArrayList<>();
        for (QuestionDto q : all) out.add(allowed.contains(q.getId()) ? q : q.withoutAnswer());
        return out;
    }

    /**
     * Thông tin đề cho học sinh (thêm vào từng đề trong /user-data): trạng thái mở, số lần đã làm,
     * lúc được xem điểm / xem lại, có xáo trộn / cho ôn tập không.
     */
    public static Map<String, Object> examInfo(ExamSettingsStore.Settings st, int attemptsUsed, long now) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", st.status(now)); // HIDDEN / SCHEDULED / OPEN / CLOSED
        m.put("openAt", ExamSettingsStore.iso(st.openAt()));
        m.put("closeAt", ExamSettingsStore.iso(st.closeAt()));
        m.put("maxAttempts", st.maxAttempts());
        m.put("attemptsUsed", attemptsUsed);
        m.put("scoreVisible", st.scoreVisible(now));
        m.put("reviewVisible", st.reviewVisible(now));
        m.put("scoreAvailableAt", ExamSettingsStore.iso(st.scoreAvailableAt()));
        m.put("reviewAvailableAt", ExamSettingsStore.iso(st.reviewAvailableAt()));
        m.put("shuffleQuestions", st.shuffleQuestions());
        m.put("shuffleChoices", st.shuffleChoices());
        m.put("allowPractice", st.allowPractice());
        m.put("preventScreenshot", st.preventScreenshot());
        m.put("maxLeaves", st.maxLeaves());
        return m;
    }
}
