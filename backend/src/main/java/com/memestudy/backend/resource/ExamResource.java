package com.memestudy.backend.resource;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.memestudy.backend.ai.ExamImportService;
import com.memestudy.backend.ai.ExamImportService.DraftQuestion;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.RoundDto;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.AuditLog;
import com.memestudy.backend.store.ClassStore;
import com.memestudy.backend.store.ExamAccess;
import com.memestudy.backend.store.InMemoryStore;
import com.memestudy.backend.store.ExamSettingsStore;
import com.memestudy.backend.store.MediaStore;
import com.memestudy.backend.store.TeacherStore;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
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
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;

/**
 * Quản lý đề cho giáo viên / quản trị (/api/exams).
 *
 * GET    /api/exams           → danh sách bài thi (source = ROUND | TEACHER)
 * POST   /api/exams/import    body { fileName, mimeType, dataBase64 } → Gemini đọc file, trả bản nháp (chưa lưu)
 * POST   /api/exams/generate  body { topic, count, level?, listening?, notes? } → Gemini soạn đề mới (bản nháp)
 * POST   /api/exams           body { roundId, title, durationMinutes, deadline?, questions[] } → lưu đề + giao cho học sinh
 * DELETE /api/exams/{id}      → xoá đề giáo viên tải lên
 * GET/PUT /api/exams/{id}/classes  { classIds } → đề giao cho lớp nào (rỗng = mọi học sinh)
 *
 * Tất cả đều cần đăng nhập bằng tài khoản TEACHER hoặc ADMIN.
 */
@Path("/exams")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ExamResource {

    private static final DateTimeFormatter DEADLINE_FORMAT = DateTimeFormatter.ofPattern("dd/MM");

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ImportRequest {
        private String fileName;
        private String mimeType;
        private String dataBase64;

        public String getFileName() { return fileName; }
        public void setFileName(String fileName) { this.fileName = fileName; }
        public String getMimeType() { return mimeType; }
        public void setMimeType(String mimeType) { this.mimeType = mimeType; }
        public String getDataBase64() { return dataBase64; }
        public void setDataBase64(String dataBase64) { this.dataBase64 = dataBase64; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class GenerateRequest {
        private String topic;
        private Integer count;
        private String level;
        private Boolean listening;
        private String notes;

        public String getTopic() { return topic; }
        public void setTopic(String topic) { this.topic = topic; }
        public Integer getCount() { return count; }
        public void setCount(Integer count) { this.count = count; }
        public String getLevel() { return level; }
        public void setLevel(String level) { this.level = level; }
        public Boolean getListening() { return listening; }
        public void setListening(Boolean listening) { this.listening = listening; }
        public String getNotes() { return notes; }
        public void setNotes(String notes) { this.notes = notes; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class CreateRequest {
        private Integer roundId;
        private String title;
        private Integer durationMinutes;
        private String deadline;
        private List<DraftQuestion> questions;

        public Integer getRoundId() { return roundId; }
        public void setRoundId(Integer roundId) { this.roundId = roundId; }
        public String getTitle() { return title; }
        public void setTitle(String title) { this.title = title; }
        public Integer getDurationMinutes() { return durationMinutes; }
        public void setDurationMinutes(Integer durationMinutes) { this.durationMinutes = durationMinutes; }
        public String getDeadline() { return deadline; }
        public void setDeadline(String deadline) { this.deadline = deadline; }
        public List<DraftQuestion> getQuestions() { return questions; }
        public void setQuestions(List<DraftQuestion> questions) { this.questions = questions; }
    }

    @GET
    public Response listExams(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        try {
            // Thêm người tạo + quyền quản lý từng đề (giáo viên chỉ sửa đề của mình)
            UserDto viewer = currentUser(authHeader);
            Map<Integer, ExamAccess.Owner> owners = ExamAccess.owners();
            List<Map<String, Object>> exams = InMemoryStore.listExams();
            for (Map<String, Object> e : exams) ExamAccess.annotate(e, viewer, owners);
            return Response.ok(ApiResponse.ok(exams)).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] listExams error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không đọc được danh sách đề.");
        }
    }

    @POST
    @Path("/import")
    public Response importFile(ImportRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        if (body == null || body.getDataBase64() == null || body.getDataBase64().isBlank()) {
            return error(Response.Status.BAD_REQUEST, "Chưa có file đề.");
        }

        String b64 = body.getDataBase64().trim();
        int comma = b64.indexOf(',');
        if (b64.startsWith("data:") && comma > 0) {
            b64 = b64.substring(comma + 1); // bỏ tiền tố "data:application/pdf;base64,"
        }
        // Ước lượng kích thước trước khi giải mã để không tốn bộ nhớ với file quá lớn
        if ((long) b64.length() * 3 / 4 > ExamImportService.MAX_FILE_BYTES + 4) {
            return error(Response.Status.REQUEST_ENTITY_TOO_LARGE, "File quá lớn (tối đa 8 MB).");
        }
        byte[] data;
        try {
            data = Base64.getMimeDecoder().decode(b64);
        } catch (IllegalArgumentException e) {
            return error(Response.Status.BAD_REQUEST, "Dữ liệu file không hợp lệ.");
        }

        try {
            Map<String, Object> draft = ExamImportService.parse(body.getFileName(), body.getMimeType(), data);
            return Response.ok(ApiResponse.ok(draft)).build();
        } catch (ExamImportService.ImportException e) {
            return Response.status(e.getStatus()).entity(ApiResponse.error(e.getMessage())).build();
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ClassesRequest {
        private List<Integer> classIds;
        public List<Integer> getClassIds() { return classIds; }
        public void setClassIds(List<Integer> classIds) { this.classIds = classIds; }
    }

    /** Đề đang giao cho lớp nào (rỗng = mọi học sinh). */
    @GET
    @Path("/{id}/classes")
    public Response examClasses(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        try {
            return Response.ok(ApiResponse.ok(Map.of("classIds", ClassStore.classIdsOf(id)))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] exam classes error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không đọc được lớp của đề.");
        }
    }

    /** Giao đề cho các lớp (chỉ lớp mình quản lý). Danh sách rỗng = mọi học sinh thấy. */
    @PUT
    @Path("/{id}/classes")
    public Response setExamClasses(@PathParam("id") int id, ClassesRequest body,
                                   @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noAccess = requireManage(authHeader, id);
        if (noAccess != null) return noAccess;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        List<Integer> ids = body == null || body.getClassIds() == null ? List.of() : body.getClassIds();
        if (ids.size() > 50) return error(Response.Status.BAD_REQUEST, "Tối đa 50 lớp.");
        try {
            if (TeacherStore.examDetail(id) == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy đề.");
            UserDto me = currentUser(authHeader);
            for (Integer cid : ids) {
                if (cid == null || !ClassStore.canManage(me, cid)) {
                    return error(Response.Status.BAD_REQUEST, "Có lớp không tồn tại hoặc không phải lớp của bạn.");
                }
            }
            ClassStore.setExamClasses(id, ids);
            AuditLog.record(currentUser(authHeader), "exam.classes", "exam", id, "Giao cho lớp: " + ids);
            return Response.ok(ApiResponse.ok(Map.of("classIds", ClassStore.classIdsOf(id)))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] set exam classes error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được lớp của đề.");
        }
    }

    /** Gemini soạn đề theo chủ đề → bản nháp (chưa lưu), giáo viên xem lại rồi tạo đề như khi tải file. */
    @POST
    @Path("/generate")
    public Response generate(GenerateRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        if (body == null) return error(Response.Status.BAD_REQUEST, "Thiếu chủ đề.");
        try {
            Map<String, Object> draft = ExamImportService.generate(body.getTopic(),
                    body.getCount() == null ? 10 : body.getCount(), body.getLevel(),
                    Boolean.TRUE.equals(body.getListening()), body.getNotes());
            return Response.ok(ApiResponse.ok(draft)).build();
        } catch (ExamImportService.ImportException e) {
            return Response.status(e.getStatus()).entity(ApiResponse.error(e.getMessage())).build();
        }
    }

    @POST
    public Response createExam(CreateRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        if (body == null) return error(Response.Status.BAD_REQUEST, "Thiếu dữ liệu đề.");

        RoundDto round = body.getRoundId() == null ? null : InMemoryStore.findRoundById(body.getRoundId());
        if (round == null) return error(Response.Status.BAD_REQUEST, "Hãy chọn vòng thi cho đề.");
        if (!round.getIsOpen() || "LOCKED".equalsIgnoreCase(round.getStatus())) {
            return error(Response.Status.BAD_REQUEST, "Vòng thi này đang khoá — học sinh chưa làm được. Hãy chọn vòng đang mở.");
        }

        String title = body.getTitle() == null ? "" : body.getTitle().trim();
        if (title.isEmpty()) return error(Response.Status.BAD_REQUEST, "Hãy nhập tên đề.");
        if (title.length() > 180) title = title.substring(0, 180);

        int duration = body.getDurationMinutes() == null ? 15 : body.getDurationMinutes();
        if (duration < 1 || duration > 180) return error(Response.Status.BAD_REQUEST, "Thời gian làm bài từ 1 đến 180 phút.");

        String deadline = body.getDeadline() == null ? "" : body.getDeadline().trim();
        if (deadline.isEmpty()) deadline = LocalDate.now().plusDays(7).format(DEADLINE_FORMAT);
        if (deadline.length() > 20) deadline = deadline.substring(0, 20);

        Object checked = validateQuestions(body.getQuestions());
        if (checked instanceof Response invalid) return invalid;
        @SuppressWarnings("unchecked")
        List<DraftQuestion> questions = (List<DraftQuestion>) checked;

        UserDto teacher = currentUser(authHeader);
        try {
            Map<String, Object> created = InMemoryStore.createTeacherExam(
                    teacher.getId(), round.getId(), title, duration, deadline, questions);
            System.out.println("[Exam] " + teacher.getUsername() + " tạo đề #" + created.get("examId")
                    + " (" + questions.size() + " câu) cho vòng " + round.getId());
            AuditLog.record(currentUser(authHeader), "exam.create", "exam", created.get("examId"), String.valueOf(created.get("title")));
            return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(created)).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] createTeacherExam error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được đề vào database. Thử lại nhé.");
        }
    }

    /** Chi tiết đề cho giáo viên: thông tin, câu hỏi (kèm đáp án, ảnh / audio) và bảng điểm học sinh. */
    @GET
    @Path("/{id}")
    public Response examDetail(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        try {
            Map<String, Object> detail = TeacherStore.examDetail(id);
            if (detail == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy đề.");
            @SuppressWarnings("unchecked")
            Map<String, Object> exam = (Map<String, Object>) detail.get("exam");
            ExamAccess.annotate(exam, currentUser(authHeader), ExamAccess.owners());
            return Response.ok(ApiResponse.ok(detail)).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] examDetail error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không đọc được chi tiết đề.");
        }
    }

    /**
     * Lưu cài đặt đề: tên, thời gian làm bài, ẩn/hiện, lịch mở/đóng, số lần làm, xem điểm / xem lại, xáo trộn, ôn tập.
     * Bài của vòng thi (exam_order > 0, chỉ quản trị viên sửa): luôn hiện, 1 lần làm chính thức — xem {@link #buildSettings}.
     */
    @PUT
    @Path("/{id}/settings")
    public Response updateSettings(@PathParam("id") int id, SettingsRequest body,
                                   @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noAccess = requireManage(authHeader, id);
        if (noAccess != null) return noAccess;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        if (body == null) return error(Response.Status.BAD_REQUEST, "Thiếu dữ liệu cài đặt.");

        Map<String, Object> exam = null;
        try {
            for (Map<String, Object> e : InMemoryStore.listExams()) {
                if (((Integer) e.get("id")) == id) exam = e;
            }
        } catch (Exception e) {
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không đọc được đề.");
        }
        if (exam == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy đề.");
        boolean teacherExam = ((Integer) exam.get("order")) == 0;

        String title = body.getTitle() == null ? (String) exam.get("title") : body.getTitle().trim();
        if (title.isEmpty()) return error(Response.Status.BAD_REQUEST, "Tên đề không được để trống.");
        if (title.length() > 180) return error(Response.Status.BAD_REQUEST, "Tên đề tối đa 180 ký tự.");
        int duration = body.getDurationMinutes() == null ? (Integer) exam.get("durationMinutes") : body.getDurationMinutes();
        if (duration < 1 || duration > 180) return error(Response.Status.BAD_REQUEST, "Thời gian làm bài từ 1 đến 180 phút.");

        SettingsCheck check = buildSettings(id, teacherExam, body);
        if (check.error() != null) return check.error();
        ExamSettingsStore.Settings settings = check.settings();
        try {
            if (!TeacherStore.updateExam(id, title, duration, settings)) {
                return error(Response.Status.NOT_FOUND, "Không tìm thấy đề.");
            }
            AuditLog.record(currentUser(authHeader), "exam.settings", "exam", id, body == null ? null : body.getTitle());
            return Response.ok(ApiResponse.ok(TeacherStore.examDetail(id))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] updateSettings error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được cài đặt.");
        }
    }

    /** Nhân bản đề → đề giáo viên mới, đang ẩn. */
    @POST
    @Path("/{id}/duplicate")
    public Response duplicate(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        try {
            Integer newId = TeacherStore.duplicateExam(id, currentUser(authHeader).getId());
            if (newId == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy đề.");
            AuditLog.record(currentUser(authHeader), "exam.duplicate", "exam", newId, "Nhân bản từ đề " + id);
            return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(Map.of("examId", newId))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] duplicate exam error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không nhân bản được đề.");
        }
    }

    /** "Cho làm lại": xoá bài làm của một học sinh trong đề. */
    @DELETE
    @Path("/{id}/attempts/{attemptId}")
    public Response resetAttempt(@PathParam("id") int id, @PathParam("attemptId") int attemptId,
                                 @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noAccess = requireManage(authHeader, id);
        if (noAccess != null) return noAccess;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        try {
            if (!TeacherStore.deleteAttempt(id, attemptId)) {
                return error(Response.Status.NOT_FOUND, "Không tìm thấy bài làm này trong đề.");
            }
            AuditLog.record(currentUser(authHeader), "exam.reset-attempt", "exam", id, "Xoá bài làm " + attemptId + " để học sinh làm lại");
            return Response.ok(ApiResponse.ok(Map.of("deleted", attemptId))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] reset attempt error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không xoá được bài làm.");
        }
    }

    /** Kiểm tra lại từng câu (không tin dữ liệu gửi lên). Trả List câu đã làm sạch, hoặc Response lỗi 400. */
    private static Object validateQuestions(List<DraftQuestion> rawQuestions) {
        // Kiểm tra lại từng câu (không tin dữ liệu gửi lên, dù đã qua AI và giáo viên)
        List<DraftQuestion> questions = new ArrayList<>();
        List<DraftQuestion> input = rawQuestions == null ? List.of() : rawQuestions;
        if (input.isEmpty()) return error(Response.Status.BAD_REQUEST, "Đề cần ít nhất 1 câu hỏi.");
        if (input.size() > ExamImportService.MAX_QUESTIONS) {
            return error(Response.Status.BAD_REQUEST, "Đề tối đa " + ExamImportService.MAX_QUESTIONS + " câu.");
        }
        for (int i = 0; i < input.size(); i++) {
            DraftQuestion q = input.get(i);
            String label = "Câu " + (i + 1) + ": ";
            String content = q == null || q.getContent() == null ? "" : q.getContent().trim();
            if (content.isEmpty()) return error(Response.Status.BAD_REQUEST, label + "thiếu nội dung.");
            if (content.length() > 1000) return error(Response.Status.BAD_REQUEST, label + "nội dung quá dài (tối đa 1000 ký tự).");
            boolean shortAnswer = q.isShortAnswer();
            List<String> choices = new ArrayList<>();
            Integer correct = 0;
            String answerText = null;
            if (shortAnswer) {
                // Tự luận ngắn: không có lựa chọn; đáp án mẫu (mỗi dòng một cách đúng) để AI so nghĩa
                List<String> accepted = com.memestudy.backend.ai.ShortAnswerGrader.acceptedList(q.getAnswerText());
                if (accepted.isEmpty()) return error(Response.Status.BAD_REQUEST, label + "chưa có đáp án mẫu.");
                answerText = String.join("\n", accepted);
                if (answerText.length() > 1000) {
                    return error(Response.Status.BAD_REQUEST, label + "đáp án mẫu quá dài (tối đa 1000 ký tự).");
                }
            } else {
                for (String c : q.getChoices() == null ? List.<String>of() : q.getChoices()) {
                    String text = c == null ? "" : c.trim();
                    if (text.isEmpty()) return error(Response.Status.BAD_REQUEST, label + "có lựa chọn bị trống.");
                    if (text.length() > 500) return error(Response.Status.BAD_REQUEST, label + "lựa chọn quá dài (tối đa 500 ký tự).");
                    choices.add(text);
                }
                if (choices.size() < 2 || choices.size() > 4) {
                    return error(Response.Status.BAD_REQUEST, label + "cần từ 2 đến 4 lựa chọn.");
                }
                correct = q.getCorrectIndex();
                if (correct == null || correct < 0 || correct >= choices.size()) {
                    return error(Response.Status.BAD_REQUEST, label + "chưa chọn đáp án đúng.");
                }
            }
            String explanation = q.getExplanation() == null ? "" : q.getExplanation().trim();
            if (explanation.length() > 1000) explanation = explanation.substring(0, 1000);

            // Ảnh / audio: chỉ nhận "media:<id>" đã tải lên qua POST /media và đúng loại file
            String imageUrl;
            String audioUrl;
            try {
                imageUrl = checkMediaRef(q.getImageUrl(), MediaStore.KIND_IMAGE);
                audioUrl = checkMediaRef(q.getAudioUrl(), MediaStore.KIND_AUDIO);
            } catch (IllegalArgumentException bad) {
                return error(Response.Status.BAD_REQUEST, label + bad.getMessage());
            } catch (java.sql.SQLException dbError) {
                System.err.println("[MariaDB] checkMediaRef error: " + dbError.getMessage());
                return error(Response.Status.INTERNAL_SERVER_ERROR, "Không kiểm tra được file đính kèm. Thử lại nhé.");
            }

            DraftQuestion clean = new DraftQuestion();
            clean.setContent(content);
            clean.setChoices(choices);
            clean.setCorrectIndex(correct);
            clean.setExplanation(explanation);
            clean.setImageUrl(imageUrl);
            clean.setAudioUrl(audioUrl);
            clean.setAnswerType(shortAnswer ? "SHORT" : "CHOICE");
            clean.setAnswerText(answerText);
            questions.add(clean);
        }
        return questions;
    }

    /** Sửa câu hỏi của đề giáo viên (thay toàn bộ). Điểm các bài đã nộp giữ nguyên, không chấm lại. */
    @PUT
    @Path("/{id}/questions")
    public Response updateQuestions(@PathParam("id") int id, CreateRequest body,
                                    @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noAccess = requireManage(authHeader, id);
        if (noAccess != null) return noAccess;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        Object checked = validateQuestions(body == null ? null : body.getQuestions());
        if (checked instanceof Response invalid) return invalid;
        @SuppressWarnings("unchecked")
        List<DraftQuestion> questions = (List<DraftQuestion>) checked;
        try {
            // Quản trị viên sửa được cả bài của vòng thi
            if (!TeacherStore.replaceQuestions(id, questions, ExamAccess.isAdmin(currentUser(authHeader)))) {
                return error(Response.Status.NOT_FOUND, "Chỉ sửa được câu hỏi của đề giáo viên tạo.");
            }
            AuditLog.record(currentUser(authHeader), "exam.questions", "exam", id, questions.size() + " câu");
            return Response.ok(ApiResponse.ok(TeacherStore.examDetail(id))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] update questions error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được câu hỏi.");
        }
    }

    /** Nhận xét của giáo viên cho một bài làm (học sinh thấy ở màn Kết quả). Rỗng = xoá nhận xét. */
    @PUT
    @Path("/{id}/attempts/{attemptId}/comment")
    public Response saveComment(@PathParam("id") int id, @PathParam("attemptId") int attemptId, CommentRequest body,
                                @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noAccess = requireManage(authHeader, id);
        if (noAccess != null) return noAccess;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        String comment = body == null || body.getComment() == null ? "" : body.getComment().trim();
        if (comment.length() > 1000) return error(Response.Status.BAD_REQUEST, "Nhận xét tối đa 1000 ký tự.");
        try {
            if (!TeacherStore.saveComment(id, attemptId, comment)) {
                return error(Response.Status.NOT_FOUND, "Không tìm thấy bài làm này trong đề.");
            }
            AuditLog.record(currentUser(authHeader), "exam.comment", "exam", id, "Nhận xét bài làm " + attemptId);
            return Response.ok(ApiResponse.ok(Map.of("attemptId", attemptId, "comment", comment))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] save comment error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được nhận xét.");
        }
    }

    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    public static class CommentRequest {
        private String comment;

        public String getComment() { return comment; }
        public void setComment(String v) { comment = v; }
    }

    /** Kết quả kiểm tra cài đặt: có {@code settings} hoặc có {@code error} (Response 400). */
    record SettingsCheck(ExamSettingsStore.Settings settings, Response error) {
    }

    /**
     * Kiểm tra dữ liệu cài đặt gửi lên và dựng {@link ExamSettingsStore.Settings} cho đề {@code examId}.
     * Dùng chung cho PUT /exams/{id}/settings và PUT /admin/rounds/{id}/settings (áp dụng cho cả vòng).
     *
     * <p>Bài của vòng ({@code teacherExam = false}): luôn hiện (muốn tạm dừng thì khoá cả vòng ở màn Sửa vòng) và
     * chỉ 1 lần làm chính thức (điểm vòng và XP tính theo lần đó); còn lại — lịch mở/đóng, xem điểm / xem lại,
     * xáo trộn, ôn tập, chống gian lận — chỉnh được như đề giáo viên.
     */
    static SettingsCheck buildSettings(int examId, boolean teacherExam, SettingsRequest body) {
        Long openAt;
        Long closeAt;
        Long reviewAt;
        try {
            openAt = parseTime(body.getOpenAt());
            closeAt = parseTime(body.getCloseAt());
            reviewAt = parseTime(body.getReviewAt());
        } catch (IllegalArgumentException bad) {
            return new SettingsCheck(null, error(Response.Status.BAD_REQUEST, "Thời điểm không hợp lệ."));
        }
        boolean visible = body.getVisible() == null || body.getVisible();
        int maxAttempts = body.getMaxAttempts() == null ? 1 : body.getMaxAttempts();
        if (!teacherExam) {
            visible = true;
            maxAttempts = 1;
        }
        String bad = null;
        if (maxAttempts < 1 || maxAttempts > ExamSettingsStore.MAX_ATTEMPTS_LIMIT) {
            bad = "Số lần làm từ 1 đến " + ExamSettingsStore.MAX_ATTEMPTS_LIMIT + ".";
        } else if (openAt != null && closeAt != null && closeAt <= openAt) {
            bad = "Thời điểm đóng đề phải sau thời điểm mở đề.";
        }
        String score = body.getScorePolicy() == null ? ExamSettingsStore.SCORE_IMMEDIATE : body.getScorePolicy();
        String review = body.getReviewPolicy() == null ? ExamSettingsStore.REVIEW_IMMEDIATE : body.getReviewPolicy();
        if (bad == null && (!ExamSettingsStore.SCORE_POLICIES.contains(score)
                || !ExamSettingsStore.REVIEW_POLICIES.contains(review))) {
            bad = "Chính sách xem điểm / xem lại không hợp lệ.";
        }
        if (bad == null && closeAt == null
                && (ExamSettingsStore.SCORE_AFTER_CLOSE.equals(score) || ExamSettingsStore.REVIEW_AFTER_CLOSE.equals(review))) {
            bad = "Chọn “sau khi đóng đề” thì cần đặt thời điểm đóng đề.";
        }
        if (bad == null && ExamSettingsStore.REVIEW_AFTER_TIME.equals(review) && reviewAt == null) {
            bad = "Hãy chọn thời điểm cho xem lại bài.";
        }
        if (bad == null && ExamSettingsStore.SCORE_HIDDEN.equals(score) && !ExamSettingsStore.REVIEW_NEVER.equals(review)) {
            bad = "Đã ẩn điểm thì không thể cho xem lại bài (xem lại sẽ lộ điểm).";
        }
        if (bad != null) return new SettingsCheck(null, error(Response.Status.BAD_REQUEST, bad));
        if (!ExamSettingsStore.REVIEW_AFTER_TIME.equals(review)) reviewAt = null;

        return new SettingsCheck(new ExamSettingsStore.Settings(examId, visible, openAt, closeAt, maxAttempts,
                score, review, reviewAt,
                Boolean.TRUE.equals(body.getShuffleQuestions()), Boolean.TRUE.equals(body.getShuffleChoices()),
                body.getAllowPractice() == null || body.getAllowPractice(),
                Boolean.TRUE.equals(body.getPreventScreenshot()),
                body.getMaxLeaves() == null ? 0 : Math.max(0, Math.min(20, body.getMaxLeaves()))), null);
    }

    /** null / rỗng → null; ISO-8601 (vd. 2026-12-01T01:00:00Z) → epoch ms. */
    private static Long parseTime(String iso) {
        if (iso == null || iso.isBlank()) return null;
        try {
            return java.time.Instant.parse(iso.trim()).toEpochMilli();
        } catch (java.time.format.DateTimeParseException e) {
            throw new IllegalArgumentException(e);
        }
    }

    @DELETE
    @Path("/{id}")
    public Response deleteExam(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        Response noAccess = requireManage(authHeader, id);
        if (noAccess != null) return noAccess;
        Response noDb = requireDatabase();
        if (noDb != null) return noDb;
        try {
            if (!InMemoryStore.deleteTeacherExam(id)) {
                return error(Response.Status.NOT_FOUND, "Không tìm thấy đề tải lên này (bài thi gốc của vòng không xoá được).");
            }
            AuditLog.record(currentUser(authHeader), "exam.delete", "exam", id, null);
            return Response.ok(ApiResponse.ok(Map.of("deleted", id))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] deleteTeacherExam error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không xoá được đề.");
        }
    }

    // ---------------------------------------------------------------- Helpers

    /** null / rỗng → null; "media:<id>" đúng loại → giữ nguyên; còn lại → IllegalArgumentException kèm lý do. */
    private static String checkMediaRef(String ref, String expectedKind) throws java.sql.SQLException {
        if (ref == null || ref.isBlank()) return null;
        // Audio đọc bằng giọng máy: "tts:<lời đọc>" (app đọc bằng expo-speech, không cần file)
        if (MediaStore.KIND_AUDIO.equals(expectedKind) && ref.startsWith("tts:")) {
            String text = ref.substring(4).trim();
            if (text.isEmpty()) throw new IllegalArgumentException("lời đọc bằng giọng máy đang trống.");
            if (text.length() > 600) throw new IllegalArgumentException("lời đọc tối đa 600 ký tự.");
            return "tts:" + text;
        }
        Integer id = MediaStore.parseRef(ref);
        String what = MediaStore.KIND_AUDIO.equals(expectedKind) ? "audio" : "ảnh";
        if (id == null) throw new IllegalArgumentException(what + " đính kèm không hợp lệ.");
        String kind = MediaStore.kindOf(id);
        if (kind == null) throw new IllegalArgumentException("không tìm thấy " + what + " đã tải lên — hãy chọn lại file.");
        if (!expectedKind.equals(kind)) throw new IllegalArgumentException("file đính kèm không phải " + what + ".");
        return MediaStore.toRef(id);
    }

    static UserDto currentUser(String authHeader) {
        Integer userId = JwtUtil.parseUserIdFromHeader(authHeader);
        return userId == null ? null : com.memestudy.backend.security.AccountGuard.user(userId);
    }

    /** null nếu là giáo viên / quản trị đang hoạt động; ngược lại là Response 401/403. Dùng chung cho các resource. */
    static Response requireTeacher(String authHeader) {
        UserDto user = currentUser(authHeader);
        if (user == null) return error(Response.Status.UNAUTHORIZED, "Bạn cần đăng nhập.");
        if (com.memestudy.backend.security.AccountGuard.LOCKED.equalsIgnoreCase(user.getStatus())) {
            return error(Response.Status.FORBIDDEN, "Tài khoản đã bị khoá. Liên hệ quản trị viên.");
        }
        if (!"TEACHER".equalsIgnoreCase(user.getRole()) && !"ADMIN".equalsIgnoreCase(user.getRole())) {
            return error(Response.Status.FORBIDDEN, "Chỉ giáo viên hoặc quản trị mới dùng được chức năng này.");
        }
        if (com.memestudy.backend.security.AccountGuard.PENDING.equalsIgnoreCase(user.getStatus())) {
            return error(Response.Status.FORBIDDEN, "Tài khoản giáo viên đang chờ quản trị viên duyệt.");
        }
        return null;
    }

    /** null nếu người gọi được quản lý đề này (admin: mọi đề; giáo viên: đề mình tạo); ngược lại 403. */
    static Response requireManage(String authHeader, int examId) {
        if (ExamAccess.canManage(currentUser(authHeader), examId)) return null;
        return error(Response.Status.FORBIDDEN,
                "Đề này của giáo viên khác (hoặc là bài của vòng thi) — bạn chỉ xem được, không sửa được.");
    }

    /** null nếu là quản trị viên đang hoạt động; ngược lại là Response 401/403. */
    static Response requireAdmin(String authHeader) {
        Response denied = requireTeacher(authHeader);
        if (denied != null) return denied;
        if (!"ADMIN".equalsIgnoreCase(currentUser(authHeader).getRole())) {
            return error(Response.Status.FORBIDDEN, "Chỉ quản trị viên mới dùng được chức năng này.");
        }
        return null;
    }

    private static Response requireDatabase() {
        if (DatabaseManager.isMariaDbAvailable()) return null;
        return error(Response.Status.SERVICE_UNAVAILABLE,
                "Chưa kết nối được MariaDB nên không lưu được đề. Kiểm tra MariaDB và backend/db.local.properties.");
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status).entity(ApiResponse.error(message)).build();
    }

    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    public static class SettingsRequest {
        private String title;
        private Integer durationMinutes;
        private Boolean visible;
        private String openAt;
        private String closeAt;
        private Integer maxAttempts;
        private String scorePolicy;
        private String reviewPolicy;
        private String reviewAt;
        private Boolean shuffleQuestions;
        private Boolean shuffleChoices;
        private Boolean allowPractice;
        private Boolean preventScreenshot;
        private Integer maxLeaves;

        public String getTitle() { return title; }
        public void setTitle(String v) { title = v; }
        public Integer getDurationMinutes() { return durationMinutes; }
        public void setDurationMinutes(Integer v) { durationMinutes = v; }
        public Boolean getVisible() { return visible; }
        public void setVisible(Boolean v) { visible = v; }
        public String getOpenAt() { return openAt; }
        public void setOpenAt(String v) { openAt = v; }
        public String getCloseAt() { return closeAt; }
        public void setCloseAt(String v) { closeAt = v; }
        public Integer getMaxAttempts() { return maxAttempts; }
        public void setMaxAttempts(Integer v) { maxAttempts = v; }
        public String getScorePolicy() { return scorePolicy; }
        public void setScorePolicy(String v) { scorePolicy = v; }
        public String getReviewPolicy() { return reviewPolicy; }
        public void setReviewPolicy(String v) { reviewPolicy = v; }
        public String getReviewAt() { return reviewAt; }
        public void setReviewAt(String v) { reviewAt = v; }
        public Boolean getShuffleQuestions() { return shuffleQuestions; }
        public void setShuffleQuestions(Boolean v) { shuffleQuestions = v; }
        public Boolean getShuffleChoices() { return shuffleChoices; }
        public void setShuffleChoices(Boolean v) { shuffleChoices = v; }
        public Boolean getAllowPractice() { return allowPractice; }
        public void setAllowPractice(Boolean v) { allowPractice = v; }
        public Boolean getPreventScreenshot() { return preventScreenshot; }
        public void setPreventScreenshot(Boolean v) { preventScreenshot = v; }
        public Integer getMaxLeaves() { return maxLeaves; }
        public void setMaxLeaves(Integer v) { maxLeaves = v; }
    }
}
