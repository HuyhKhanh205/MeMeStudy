package com.memestudy.backend.resource;

import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.AttemptDto;
import com.memestudy.backend.model.AttemptResultDto;
import com.memestudy.backend.model.QuestionDto;
import com.memestudy.backend.model.SubmitRequestDto;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.ExamSettingsStore;
import com.memestudy.backend.store.InMemoryStore;
import com.memestudy.backend.store.StudentView;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * REST Resource quản lý Lịch sử lượt thi & Nộp bài (/attempts) kết nối MariaDB.
 */
@Path("/attempts")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class AttemptResource {

    @GET
    public Response getMyResults(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        List<AttemptResultDto> results = StudentView.maskAll(InMemoryStore.getResultsForUser(userId));
        return Response.ok(ApiResponse.ok(results)).build();
    }

    @POST
    @Path("/{attemptId}/submit")
    public Response submitAttempt(
            @PathParam("attemptId") int attemptId,
            SubmitRequestDto body,
            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader
    ) {
        int userId = JwtUtil.requireUserId(authHeader);
        AttemptDto attempt = InMemoryStore.getActiveAttempt(attemptId);
        if (attempt == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(ApiResponse.error("Không tìm thấy lượt thi."))
                    .build();
        }
        if (attempt.getUserId() != userId) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(ApiResponse.error("Bạn không có quyền nộp lượt thi này."))
                    .build();
        }
        if ("SUBMITTED".equalsIgnoreCase(attempt.getStatus())) {
            return Response.status(Response.Status.CONFLICT)
                    .entity(ApiResponse.error("Bài thi đã được nộp trước đó."))
                    .build();
        }

        attempt.setStatus("SUBMITTED");

        List<SubmitRequestDto.AnswerItem> submittedAnswers =
                body != null && body.getAnswers() != null ? body.getAnswers() : List.of();

        List<AttemptResultDto.QuestionReviewItem> review = new ArrayList<>();
        int correctCount = 0;

        for (QuestionDto q : attempt.getQuestions()) {
            QuestionDto fullQuestion = InMemoryStore.findQuestionById(q.getId());
            Integer selectedChoiceId = null;
            for (SubmitRequestDto.AnswerItem ans : submittedAnswers) {
                if (ans.getQuestionId() == q.getId()) {
                    selectedChoiceId = ans.getChoiceId();
                    break;
                }
            }
            boolean isCorrect = fullQuestion != null
                    && fullQuestion.getCorrectChoiceId() != null
                    && selectedChoiceId != null
                    && fullQuestion.getCorrectChoiceId().equals(selectedChoiceId);

            if (isCorrect) {
                correctCount++;
            }
            review.add(new AttemptResultDto.QuestionReviewItem(q.getId(), isCorrect, selectedChoiceId));
        }

        int totalQuestions = attempt.getQuestions().isEmpty() ? 10 : attempt.getQuestions().size();
        // Thang điểm 100 theo tỉ lệ câu đúng (đề 10 câu: mỗi câu 10 điểm; đề giáo viên tải lên có thể khác 10 câu)
        int score = (int) Math.round(correctCount * 100.0 / totalQuestions);
        String submittedAt = Instant.now().toString();
        // Thời gian làm bài do MÁY CHỦ tính (lúc bắt đầu → lúc nộp), không tin số app gửi lên.
        // Nộp quá giờ quá 30 giây (bù độ trễ mạng) vẫn nhận nhưng ghi số giây trễ để giáo viên thấy.
        long nowMs = System.currentTimeMillis();
        Integer durationSecs = body != null && body.getDurationSeconds() != null ? body.getDurationSeconds() : 420;
        int lateSecs = 0;
        try {
            long started = Instant.parse(attempt.getStartedAt()).toEpochMilli();
            long expires = Instant.parse(attempt.getExpiresAt()).toEpochMilli();
            durationSecs = (int) Math.max(0, (nowMs - started) / 1000);
            long over = (nowMs - expires) / 1000 - 30;
            lateSecs = (int) Math.max(0, over);
        } catch (Exception ignored) {
            // lượt thi cũ không có mốc giờ → giữ số app gửi
        }
        int leaves = body != null && body.getLeaveCount() != null ? Math.max(0, Math.min(999, body.getLeaveCount())) : 0;
        // Chế độ lấy từ lúc bắt đầu (máy chủ đã kiểm tra quyền), không tin giá trị app gửi lúc nộp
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
                submittedAt,
                durationSecs,
                mode,
                review
        );
        result.setLateSeconds(lateSecs);
        result.setLeaveCount(leaves);

        InMemoryStore.addResultForUser(attempt.getUserId(), result);
        // Trả về theo cài đặt đề: chưa tới lúc xem điểm / xem lại thì che (bài vẫn được lưu đầy đủ)
        AttemptResultDto visible = StudentView.mask(result,
                ExamSettingsStore.get(attempt.getExamId()), System.currentTimeMillis());
        return Response.ok(ApiResponse.ok(visible)).build();
    }

    @GET
    @Path("/{attemptId}/review")
    public Response getAttemptReview(
            @PathParam("attemptId") int attemptId,
            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader
    ) {
        int targetUserId = JwtUtil.requireUserId(authHeader);

        List<AttemptResultDto> results = InMemoryStore.getResultsForUser(targetUserId);
        AttemptResultDto found = null;
        for (AttemptResultDto r : results) {
            if (r.getAttemptId() == attemptId) {
                found = r;
                break;
            }
        }
        if (found == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(ApiResponse.error("Không tìm thấy kết quả lượt thi."))
                    .build();
        }

        // Xem lại bài (đáp án đúng, lời giải) chỉ khi cài đặt đề cho phép
        ExamSettingsStore.Settings st = ExamSettingsStore.get(found.getExamId() != null ? found.getExamId() : 0);
        if (!st.reviewVisible(System.currentTimeMillis())) {
            Long at = st.reviewAvailableAt();
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(ApiResponse.error(at == null
                            ? "Giáo viên không cho xem lại bài này."
                            : "Bài được xem lại từ " + ExamSettingsStore.label(at) + "."))
                    .build();
        }

        List<Map<String, Object>> reviewDetails = new ArrayList<>();
        int examId = found.getExamId() != null ? found.getExamId() : 201;
        List<QuestionDto> examQuestions = InMemoryStore.getQuestionsForExam(examId);
        List<AttemptResultDto.QuestionReviewItem> reviewItems =
                found.getReview() != null ? found.getReview() : List.of();

        for (int i = 0; i < examQuestions.size(); i++) {
            QuestionDto q = examQuestions.get(i);
            AttemptResultDto.QuestionReviewItem item = null;
            for (AttemptResultDto.QuestionReviewItem ri : reviewItems) {
                if (ri.getQuestionId() == q.getId()) {
                    item = ri;
                    break;
                }
            }
            if (item == null && i < reviewItems.size()) {
                item = reviewItems.get(i);
            }

            Map<String, Object> row = new HashMap<>();
            row.put("questionId", q.getId());
            row.put("content", q.getContent());
            row.put("choices", q.getChoices());
            row.put("selectedChoiceId", item != null ? item.getChoiceId() : null);
            row.put("correctChoiceId", q.getCorrectChoiceId());
            row.put("explanation", q.getExplanation());
            reviewDetails.add(row);
        }

        return Response.ok(ApiResponse.ok(reviewDetails)).build();
    }
}
