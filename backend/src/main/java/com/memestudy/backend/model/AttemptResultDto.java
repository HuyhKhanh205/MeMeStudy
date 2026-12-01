package com.memestudy.backend.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public class AttemptResultDto {
    private int id;
    private int attemptId;
    private Integer userId;
    private String seasonId;
    private int roundId;
    private Integer examId;
    private String roundTitle;
    private String examTitle;
    private Integer examOrder;
    private int score;
    private int correctCount;
    private int totalQuestions;
    private String submittedAt;
    private Integer durationSeconds;
    private String mode;
    private List<QuestionReviewItem> review;
    /** true = giáo viên chưa cho xem điểm: score / correctCount / review đã bị che (không phải điểm thật). */
    private Boolean scoreHidden;
    /** true = có điểm nhưng chưa được xem lại bài (đáp án, lời giải). */
    private Boolean reviewHidden;
    /** ISO-8601: lúc được xem điểm / xem lại; null = không bao giờ (hoặc đã được xem). */
    private String scoreAvailableAt;
    private String reviewAvailableAt;
    /** Số giây nộp sau khi hết giờ (máy chủ tự tính từ lúc bắt đầu). */
    private Integer lateSeconds;
    /** Số lần học sinh rời ứng dụng trong lúc làm bài (app báo lên). */
    private Integer leaveCount;
    /** Nhận xét của giáo viên cho bài làm. */
    private String teacherComment;

    public static class QuestionReviewItem {
        private int questionId;
        private boolean correct;
        private Integer choiceId;

        public QuestionReviewItem() {
        }

        public QuestionReviewItem(int questionId, boolean correct, Integer choiceId) {
            this.questionId = questionId;
            this.correct = correct;
            this.choiceId = choiceId;
        }

        public int getQuestionId() {
            return questionId;
        }

        public void setQuestionId(int questionId) {
            this.questionId = questionId;
        }

        public boolean isCorrect() {
            return correct;
        }

        public void setCorrect(boolean correct) {
            this.correct = correct;
        }

        public Integer getChoiceId() {
            return choiceId;
        }

        public void setChoiceId(Integer choiceId) {
            this.choiceId = choiceId;
        }

        /** Câu tự luận ngắn: học sinh gõ gì, AI nhận xét gì */
        private String answerText;
        private String feedback;

        public String getAnswerText() { return answerText; }
        public void setAnswerText(String answerText) { this.answerText = answerText; }
        public String getFeedback() { return feedback; }
        public void setFeedback(String feedback) { this.feedback = feedback; }
    }

    public AttemptResultDto() {
    }

    public AttemptResultDto(
            int attemptId,
            int roundId,
            String roundTitle,
            int score,
            int correctCount,
            int totalQuestions,
            String submittedAt,
            List<QuestionReviewItem> review
    ) {
        this(attemptId, 1, "2026-2027", roundId, 101, roundTitle, "Bài 1", 1, score, correctCount, totalQuestions, submittedAt, 420, "exam", review);
    }

    public AttemptResultDto(
            int attemptId,
            Integer userId,
            String seasonId,
            int roundId,
            Integer examId,
            String roundTitle,
            String examTitle,
            Integer examOrder,
            int score,
            int correctCount,
            int totalQuestions,
            String submittedAt,
            Integer durationSeconds,
            String mode,
            List<QuestionReviewItem> review
    ) {
        this.id = attemptId;
        this.attemptId = attemptId;
        this.userId = userId;
        this.seasonId = seasonId;
        this.roundId = roundId;
        this.examId = examId;
        this.roundTitle = roundTitle;
        this.examTitle = examTitle;
        this.examOrder = examOrder;
        this.score = score;
        this.correctCount = correctCount;
        this.totalQuestions = totalQuestions;
        this.submittedAt = submittedAt;
        this.durationSeconds = durationSeconds;
        this.mode = mode;
        this.review = review;
    }

    public int getId() {
        return id;
    }

    public void setId(int id) {
        this.id = id;
    }

    public int getAttemptId() {
        return attemptId;
    }

    public void setAttemptId(int attemptId) {
        this.attemptId = attemptId;
        this.id = attemptId;
    }

    public Integer getUserId() {
        return userId;
    }

    public void setUserId(Integer userId) {
        this.userId = userId;
    }

    public String getSeasonId() {
        return seasonId;
    }

    public void setSeasonId(String seasonId) {
        this.seasonId = seasonId;
    }

    public int getRoundId() {
        return roundId;
    }

    public void setRoundId(int roundId) {
        this.roundId = roundId;
    }

    public Integer getExamId() {
        return examId;
    }

    public void setExamId(Integer examId) {
        this.examId = examId;
    }

    public String getRoundTitle() {
        return roundTitle;
    }

    public void setRoundTitle(String roundTitle) {
        this.roundTitle = roundTitle;
    }

    public String getExamTitle() {
        return examTitle;
    }

    public void setExamTitle(String examTitle) {
        this.examTitle = examTitle;
    }

    public Integer getExamOrder() {
        return examOrder;
    }

    public void setExamOrder(Integer examOrder) {
        this.examOrder = examOrder;
    }

    public int getScore() {
        return score;
    }

    public void setScore(int score) {
        this.score = score;
    }

    public int getCorrectCount() {
        return correctCount;
    }

    public void setCorrectCount(int correctCount) {
        this.correctCount = correctCount;
    }

    public int getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(int totalQuestions) {
        this.totalQuestions = totalQuestions;
    }

    public String getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(String submittedAt) {
        this.submittedAt = submittedAt;
    }

    public Integer getDurationSeconds() {
        return durationSeconds;
    }

    public void setDurationSeconds(Integer durationSeconds) {
        this.durationSeconds = durationSeconds;
    }

    public String getMode() {
        return mode;
    }

    public void setMode(String mode) {
        this.mode = mode;
    }

    public List<QuestionReviewItem> getReview() {
        return review;
    }

    public void setReview(List<QuestionReviewItem> review) {
        this.review = review;
    }

    public Boolean getScoreHidden() { return scoreHidden; }
    public void setScoreHidden(Boolean v) { scoreHidden = v; }
    public Boolean getReviewHidden() { return reviewHidden; }
    public void setReviewHidden(Boolean v) { reviewHidden = v; }
    public String getScoreAvailableAt() { return scoreAvailableAt; }
    public void setScoreAvailableAt(String v) { scoreAvailableAt = v; }
    public String getReviewAvailableAt() { return reviewAvailableAt; }
    public void setReviewAvailableAt(String v) { reviewAvailableAt = v; }

    /** Bản sao nông (để che điểm / bài xem lại mà không sửa bản gốc đang lưu trong bộ nhớ). */
    public AttemptResultDto copy() {
        AttemptResultDto c = new AttemptResultDto(attemptId, userId, seasonId, roundId, examId, roundTitle, examTitle,
                examOrder, score, correctCount, totalQuestions, submittedAt, durationSeconds, mode, review);
        c.setId(id);
        c.scoreHidden = scoreHidden;
        c.reviewHidden = reviewHidden;
        c.scoreAvailableAt = scoreAvailableAt;
        c.reviewAvailableAt = reviewAvailableAt;
        c.lateSeconds = lateSeconds;
        c.leaveCount = leaveCount;
        c.teacherComment = teacherComment;
        return c;
    }

    public Integer getLateSeconds() { return lateSeconds; }
    public void setLateSeconds(Integer v) { lateSeconds = v; }
    public String getTeacherComment() { return teacherComment; }
    public void setTeacherComment(String v) { teacherComment = v; }
    public Integer getLeaveCount() { return leaveCount; }
    public void setLeaveCount(Integer v) { leaveCount = v; }
}
