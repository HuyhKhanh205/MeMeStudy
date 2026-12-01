package com.memestudy.backend.store;

import com.memestudy.backend.ai.ShortAnswerGrader;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.AttemptDto;
import com.memestudy.backend.model.AttemptResultDto;
import com.memestudy.backend.model.QuestionDto;
import com.memestudy.backend.model.SubmitRequestDto;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Chấm và lưu một lượt thi — dùng chung cho nộp bài bình thường (POST /attempts/{id}/submit) và tự nộp khi
 * hết giờ mà học sinh không quay lại ({@link #finalizeExpired}).
 */
public final class AttemptGrading {

    private AttemptGrading() {
    }

    /**
     * Chấm điểm theo đáp án trong database (không tin app), lưu kết quả, xoá lượt khỏi danh sách đang làm.
     *
     * @param auto true = máy chủ tự nộp vì quá giờ: thời gian làm tính tới lúc hết giờ, không tính nộp trễ
     * @return kết quả đầy đủ (chưa che theo cài đặt đề)
     */
    public static AttemptResultDto finish(AttemptDto attempt, List<SubmitRequestDto.AnswerItem> submittedAnswers,
                                          int leaveCount, boolean auto) {
        attempt.setStatus("SUBMITTED");
        List<SubmitRequestDto.AnswerItem> answers = submittedAnswers == null ? List.of() : submittedAnswers;

        List<AttemptResultDto.QuestionReviewItem> review = new ArrayList<>();
        int correctCount = 0;
        Map<Integer, QuestionDto> byId = new HashMap<>();
        for (QuestionDto fq : InMemoryStore.getQuestions()) byId.put(fq.getId(), fq);
        // Câu tự luận ngắn: gom lại chấm một lượt (Gemini so nghĩa với đáp án mẫu)
        List<Integer> shortIndexes = new ArrayList<>();
        List<ShortAnswerGrader.Item> shortItems = new ArrayList<>();

        for (QuestionDto q : attempt.getQuestions()) {
            QuestionDto full = byId.get(q.getId());
            Integer selectedChoiceId = null;
            String answerText = null;
            for (SubmitRequestDto.AnswerItem ans : answers) {
                if (ans.getQuestionId() == q.getId()) {
                    selectedChoiceId = ans.getChoiceId();
                    answerText = ans.getAnswerText();
                    break;
                }
            }
            if (full != null && full.isShortAnswer()) {
                String text = answerText == null ? "" : answerText.trim();
                if (text.length() > ShortAnswerGrader.MAX_ANSWER_CHARS) {
                    text = text.substring(0, ShortAnswerGrader.MAX_ANSWER_CHARS);
                }
                AttemptResultDto.QuestionReviewItem item = new AttemptResultDto.QuestionReviewItem(q.getId(), false, null);
                item.setAnswerText(text.isEmpty() ? null : text);
                shortIndexes.add(review.size());
                shortItems.add(new ShortAnswerGrader.Item(full.getContent(), full.getAnswerText(), text));
                review.add(item);
                continue;
            }
            boolean isCorrect = full != null
                    && full.getCorrectChoiceId() != null
                    && selectedChoiceId != null
                    && full.getCorrectChoiceId().equals(selectedChoiceId);
            if (isCorrect) correctCount++;
            review.add(new AttemptResultDto.QuestionReviewItem(q.getId(), isCorrect, selectedChoiceId));
        }
        if (!shortItems.isEmpty()) {
            List<ShortAnswerGrader.Grade> grades = ShortAnswerGrader.gradeAll(shortItems);
            for (int k = 0; k < grades.size(); k++) {
                AttemptResultDto.QuestionReviewItem item = review.get(shortIndexes.get(k));
                item.setCorrect(grades.get(k).correct());
                item.setFeedback(grades.get(k).feedback());
                if (grades.get(k).correct()) correctCount++;
            }
        }

        int totalQuestions = attempt.getQuestions().isEmpty() ? 10 : attempt.getQuestions().size();
        // Thang điểm 100 theo tỉ lệ câu đúng (đề 10 câu: mỗi câu 10 điểm; đề giáo viên tải lên có thể khác 10 câu)
        int score = (int) Math.round(correctCount * 100.0 / totalQuestions);
        // Thời gian làm bài do MÁY CHỦ tính (lúc bắt đầu → lúc nộp), không tin số app gửi lên.
        // Nộp quá giờ quá 30 giây (bù độ trễ mạng) vẫn nhận nhưng ghi số giây trễ để giáo viên thấy.
        long nowMs = System.currentTimeMillis();
        int durationSecs = 0;
        int lateSecs = 0;
        try {
            long started = Instant.parse(attempt.getStartedAt()).toEpochMilli();
            long expires = Instant.parse(attempt.getExpiresAt()).toEpochMilli();
            long end = auto ? Math.min(nowMs, expires) : nowMs;
            durationSecs = (int) Math.max(0, (end - started) / 1000);
            if (!auto) lateSecs = (int) Math.max(0, (nowMs - expires) / 1000 - 30);
        } catch (Exception ignored) {
            // lượt thi cũ không có mốc giờ
        }
        int leaves = Math.max(0, Math.min(999, leaveCount));
        String mode = attempt.getMode() != null ? attempt.getMode() : "exam";

        AttemptResultDto result = new AttemptResultDto(
                attempt.getId(),
                attempt.getUserId(),
                attempt.getSeasonId() != null ? attempt.getSeasonId() : "2026-2027",
                attempt.getRoundId(),
                attempt.getExamId(),
                attempt.getRoundTitle(),
                attempt.getExamTitle() != null ? attempt.getExamTitle() : ("Bài " + attempt.getExamOrder()),
                attempt.getExamOrder(),
                score,
                correctCount,
                totalQuestions,
                Instant.now().toString(),
                durationSecs,
                mode,
                review);
        result.setLateSeconds(lateSecs);
        result.setLeaveCount(leaves);

        InMemoryStore.addResultForUser(attempt.getUserId(), result);
        InMemoryStore.forgetActiveAttempt(attempt.getId());
        return result;
    }

    /**
     * Tự nộp các lượt đã quá giờ (kể cả thời gian bù) mà học sinh chưa nộp — với các đáp án đã lưu nháp.
     * Gọi trước khi học sinh bắt đầu bài mới và khi tải dữ liệu trang chủ, để lượt bỏ dở vẫn được tính
     * (không lợi dụng thoát ra để lấy lại đủ giờ).
     */
    public static void finalizeExpired(int userId) {
        if (!DatabaseManager.isMariaDbAvailable()) return;
        try {
            for (int id : ActiveAttemptStore.expiredIds(userId, System.currentTimeMillis())) {
                AttemptDto attempt = InMemoryStore.getActiveAttempt(id);
                if (attempt == null) continue;
                synchronized (attempt) {
                    if ("SUBMITTED".equalsIgnoreCase(attempt.getStatus())) continue;
                    ActiveAttemptStore.Draft draft = ActiveAttemptStore.draft(id);
                    finish(attempt, draft.answers(), draft.leaveCount(), true);
                    System.out.println("[Attempt] Tự nộp lượt " + id + " (học sinh " + userId + ", quá giờ, "
                            + draft.answers().size() + " câu đã lưu)");
                }
            }
        } catch (Exception e) {
            System.err.println("[Attempt] finalizeExpired error: " + e.getMessage());
            DatabaseManager.failIfProduction(e);
        }
    }
}
