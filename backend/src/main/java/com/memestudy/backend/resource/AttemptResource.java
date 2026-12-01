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
import jakarta.ws.rs.PUT;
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
        AttemptResultDto result;
        // Khoá theo lượt: hai lần bấm nộp / tự nộp quá giờ chạy cùng lúc thì chỉ một lần được chấm
        synchronized (attempt) {
            if ("SUBMITTED".equalsIgnoreCase(attempt.getStatus())) {
                return Response.status(Response.Status.CONFLICT)
                        .entity(ApiResponse.error("Bài thi đã được nộp trước đó."))
                        .build();
            }
            int leaves = body != null && body.getLeaveCount() != null ? body.getLeaveCount() : 0;
            try {
                // Lần rời bài đã ghi trong bản nháp (vd. thoát giữa chừng rồi vào lại) cũng được tính
                if (com.memestudy.backend.db.DatabaseManager.isMariaDbAvailable()) {
                    leaves = Math.max(leaves, com.memestudy.backend.store.ActiveAttemptStore.draft(attemptId).leaveCount());
                }
            } catch (Exception ignored) {
                // không đọc được bản nháp → dùng số app gửi
            }
            result = com.memestudy.backend.store.AttemptGrading.finish(attempt,
                    body != null ? body.getAnswers() : null, leaves, false);
        }
        // Trả về theo cài đặt đề: chưa tới lúc xem điểm / xem lại thì che (bài vẫn được lưu đầy đủ)
        AttemptResultDto visible = StudentView.mask(result,
                ExamSettingsStore.get(attempt.getExamId()), System.currentTimeMillis());
        return Response.ok(ApiResponse.ok(visible)).build();
    }

    /**
     * Lưu nháp đáp án của lượt đang làm (app gọi mỗi khi học sinh chọn / gõ, và khi bấm thoát giữa chừng)
     * → vào lại trong thời gian làm bài thì làm tiếp với đáp án cũ; hết giờ không quay lại thì bài tự nộp với bản nháp.
     */
    @PUT
    @Path("/{attemptId}/draft")
    public Response saveDraft(
            @PathParam("attemptId") int attemptId,
            SubmitRequestDto body,
            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader
    ) {
        int userId = JwtUtil.requireUserId(authHeader);
        AttemptDto attempt = InMemoryStore.getActiveAttempt(attemptId);
        if (attempt == null) {
            return Response.status(Response.Status.NOT_FOUND).entity(ApiResponse.error("Không tìm thấy lượt thi.")).build();
        }
        if (attempt.getUserId() != userId) {
            return Response.status(Response.Status.FORBIDDEN).entity(ApiResponse.error("Không phải lượt thi của bạn.")).build();
        }
        if ("SUBMITTED".equalsIgnoreCase(attempt.getStatus())) {
            return Response.status(Response.Status.CONFLICT).entity(ApiResponse.error("Bài thi đã được nộp.")).build();
        }
        if (!com.memestudy.backend.db.DatabaseManager.isMariaDbAvailable()) {
            return Response.ok(ApiResponse.ok(java.util.Map.of("saved", false))).build();
        }
        try {
            java.util.List<SubmitRequestDto.AnswerItem> answers = body != null && body.getAnswers() != null
                    ? body.getAnswers() : java.util.List.of();
            if (answers.size() > 500) {
                return Response.status(Response.Status.BAD_REQUEST).entity(ApiResponse.error("Bản nháp quá lớn.")).build();
            }
            com.memestudy.backend.store.ActiveAttemptStore.saveDraft(attemptId, answers,
                    body != null && body.getLeaveCount() != null ? body.getLeaveCount() : 0);
            return Response.ok(ApiResponse.ok(java.util.Map.of("saved", true, "expiresAt", attempt.getExpiresAt()))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] saveDraft error: " + e.getMessage());
            return Response.status(Response.Status.INTERNAL_SERVER_ERROR)
                    .entity(ApiResponse.error("Không lưu được bản nháp.")).build();
        }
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
            row.put("answerType", q.getAnswerType());
            if (q.isShortAnswer()) {
                row.put("acceptedAnswer", q.getAnswerText());
                row.put("answerText", item != null ? item.getAnswerText() : null);
                row.put("feedback", item != null ? item.getFeedback() : null);
                row.put("correct", item != null && item.isCorrect());
            }
            row.put("explanation", q.getExplanation());
            reviewDetails.add(row);
        }

        return Response.ok(ApiResponse.ok(reviewDetails)).build();
    }
}
