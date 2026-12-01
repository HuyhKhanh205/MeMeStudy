package com.memestudy.backend.resource;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.PracticeStore;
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
import java.util.Map;

/**
 * Ôn tập nhanh / luyện theo chủ đề.
 *
 * <pre>
 * GET  /practice/topics                              → số câu luyện được theo chủ đề
 * GET  /practice/catalog                            → chủ đề từ vựng + thì ngữ pháp
 * POST /practice/start { topic, sub?, count? }       → phiên mới (sub: chủ đề từ vựng / thì, lấy từ kho riêng): { sessionId, title, questions (không có đáp án) }
 * POST /practice/{sessionId}/answer { questionId, choiceId? , answerText? } → chấm ngay câu đó
 * POST /practice/{sessionId}/finish                  → tổng kết, cộng XP
 * </pre>
 */
@Path("/practice")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class PracticeResource {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class StartRequest {
        private String topic;
        private Integer count;
        /** Chủ đề từ vựng / thì ngữ pháp (key trong /practice/catalog) */
        private String sub;
        public String getSub() { return sub; }
        public void setSub(String sub) { this.sub = sub; }
        public String getTopic() { return topic; }
        public void setTopic(String topic) { this.topic = topic; }
        public Integer getCount() { return count; }
        public void setCount(Integer count) { this.count = count; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class AnswerRequest {
        private Integer questionId;
        private Integer choiceId;
        private String answerText;
        public Integer getQuestionId() { return questionId; }
        public void setQuestionId(Integer questionId) { this.questionId = questionId; }
        public Integer getChoiceId() { return choiceId; }
        public void setChoiceId(Integer choiceId) { this.choiceId = choiceId; }
        public String getAnswerText() { return answerText; }
        public void setAnswerText(String answerText) { this.answerText = answerText; }
    }

    private static Response error(int status, String message) {
        return Response.status(status).entity(ApiResponse.error(message)).build();
    }

    /** Danh mục chủ đề từ vựng + thì / điểm ngữ pháp (kèm số câu đã có trong kho). */
    @GET
    @Path("/catalog")
    public Response catalog(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        JwtUtil.requireUserId(authHeader);
        return Response.ok(ApiResponse.ok(com.memestudy.backend.store.PracticeBank.catalog())).build();
    }

    @GET
    @Path("/topics")
    public Response topics(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        return Response.ok(ApiResponse.ok(PracticeStore.topicCounts(userId))).build();
    }

    @POST
    @Path("/start")
    public Response start(StartRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        Map<String, Object> session;
        try {
            session = PracticeStore.start(userId, body == null ? null : body.getTopic(), body == null ? null : body.getSub(),
                    body == null || body.getCount() == null ? 10 : body.getCount());
        } catch (Exception e) {
            System.err.println("[Practice] start error: " + e.getMessage());
            return error(500, "Không lấy được câu luyện tập. Thử lại nhé.");
        }
        if (session == null) return error(400, "Chủ đề không hợp lệ.");
        return Response.ok(ApiResponse.ok(session)).build();
    }

    @POST
    @Path("/{sessionId}/answer")
    public Response answer(@PathParam("sessionId") String sessionId, AnswerRequest body,
                           @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        if (body == null || body.getQuestionId() == null) return error(400, "Thiếu câu hỏi.");
        try {
            return Response.ok(ApiResponse.ok(PracticeStore.answer(userId, sessionId, body.getQuestionId(),
                    body.getChoiceId(), body.getAnswerText()))).build();
        } catch (PracticeStore.PracticeException e) {
            return error(e.getStatus(), e.getMessage());
        } catch (Exception e) {
            System.err.println("[Practice] answer error: " + e.getMessage());
            return error(500, "Không chấm được câu này. Thử lại nhé.");
        }
    }

    @POST
    @Path("/{sessionId}/finish")
    public Response finish(@PathParam("sessionId") String sessionId,
                           @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        try {
            return Response.ok(ApiResponse.ok(PracticeStore.finish(userId, sessionId))).build();
        } catch (PracticeStore.PracticeException e) {
            return error(e.getStatus(), e.getMessage());
        } catch (Exception e) {
            System.err.println("[Practice] finish error: " + e.getMessage());
            return error(500, "Không lưu được kết quả luyện tập.");
        }
    }
}
