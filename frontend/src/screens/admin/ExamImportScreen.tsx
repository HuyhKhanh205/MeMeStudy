import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import Button from '../../components/Button';
import Card from '../../components/Card';
import Emoji from '../../components/Emoji';
import DraftQuestionCard from '../../components/exam/DraftQuestionCard';
import { Animated, Float, listEntering } from '../../components/motion';
import Screen from '../../components/Screen';
import TextField from '../../components/TextField';
import type { TeacherStackParamList } from '../../navigation/types';
import {
  queryErrorMessage,
  useCreateExamMutation,
  useGenerateExamMutation,
  useGetRoundsQuery,
  useImportExamFileMutation,
} from '../../store/api';
import { colors, radius, spacing } from '../../theme';
import type { DraftQuestion, ExamDraft } from '../../types';
import { confirm, showAlert } from '../../utils/confirm';
import { readPickedFileBase64 } from '../../utils/fileBase64';
import { formatBytes } from '../../utils/media';

type Props = NativeStackScreenProps<TeacherStackParamList, 'ExamImport'>;

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ACCEPTED_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'text/plain',
];
const MAX_QUESTIONS = 50;

/** Câu hỏi trống để giáo viên tự soạn. */
function emptyQuestion(): DraftQuestion {
  return { content: '', choices: ['', '', '', ''], correctIndex: 0, explanation: '' };
}

/** Kiểm tra trước khi gửi (backend vẫn kiểm tra lại): trả về câu báo lỗi đầu tiên, hoặc null. */
function firstProblem(questions: DraftQuestion[]): string | null {
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q.content.trim()) return `Câu ${i + 1}: chưa có nội dung.`;
    if (q.answerType === 'SHORT') {
      if (!(q.answerText ?? '').trim()) return `Câu ${i + 1}: chưa có đáp án mẫu cho câu tự luận.`;
    } else {
      if (q.choices.length < 2) return `Câu ${i + 1}: cần ít nhất 2 lựa chọn.`;
      if (q.choices.some((c) => !c.trim())) return `Câu ${i + 1}: còn lựa chọn để trống.`;
    }
    if (q.audioUrl?.startsWith('tts:') && !q.audioUrl.slice(4).trim()) {
      return `Câu ${i + 1}: lời đọc bằng giọng máy đang trống.`;
    }
  }
  return null;
}

/** Hạn nộp mặc định: 7 ngày sau, dạng dd/MM như dữ liệu đề giao có sẵn. */
function defaultDeadline(): string {
  const d = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Soạn bài kiểm tra cho học sinh, theo 2 cách:
 * - tải file đề (PDF / Word / ảnh chụp) → Gemini tách thành câu hỏi trắc nghiệm, hoặc
 * - soạn thủ công từ đầu.
 * Sau đó giáo viên sửa câu hỏi / lựa chọn / đáp án, gắn ẢNH hoặc AUDIO cho từng câu
 * → "Tạo bài kiểm tra" lưu vào MariaDB và giao cho học sinh.
 */
export default function ExamImportScreen({ navigation }: Props) {
  const { data: rounds } = useGetRoundsQuery();
  const openRounds = (rounds ?? []).filter((r) => r.isOpen);
  const [roundId, setRoundId] = useState<number | null>(null);
  const selectedRoundId = roundId ?? openRounds[openRounds.length - 1]?.id ?? null;

  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [draft, setDraft] = useState<ExamDraft | null>(null);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState('15');
  const [deadline, setDeadline] = useState(defaultDeadline());

  const [importFile, importState] = useImportExamFileMutation();
  const [generateExam, generateState] = useGenerateExamMutation();
  // Gemini soạn đề theo chủ đề
  const [topic, setTopic] = useState('');
  const [genCount, setGenCount] = useState('10');
  const [genLevel, setGenLevel] = useState('');
  const [genListening, setGenListening] = useState(false);
  const [genNotes, setGenNotes] = useState('');
  const [createExam, createState] = useCreateExamMutation();
  const [readError, setReadError] = useState<string | null>(null);

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ACCEPTED_TYPES,
      copyToCacheDirectory: true,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    if (asset.size && asset.size > MAX_FILE_BYTES) {
      void showAlert(
        'File quá lớn',
        'Hãy chọn file nhỏ hơn 8 MB (có thể tách đề thành nhiều file).',
      );
      return;
    }
    setFile(asset);
    setDraft(null);
    setReadError(null);
    importState.reset();
  };

  const readWithGemini = async () => {
    if (!file) return;
    setReadError(null);
    let dataBase64: string;
    try {
      dataBase64 = await readPickedFileBase64(file);
    } catch (e) {
      setReadError(e instanceof Error ? e.message : 'Không đọc được file.');
      return;
    }
    const result = await importFile({
      fileName: file.name,
      mimeType: file.mimeType ?? '',
      dataBase64,
    });
    if ('data' in result && result.data) {
      setDraft(result.data);
      setTitle(result.data.title);
    }
  };

  const generateWithGemini = async () => {
    const count = Number.parseInt(genCount, 10);
    if (topic.trim().length < 3) {
      void showAlert(
        'Thiếu chủ đề',
        'Hãy nhập chủ đề cụ thể, vd "Unit 6: Our School – đồ dùng học tập".',
      );
      return;
    }
    if (!Number.isFinite(count) || count < 1 || count > 30) {
      void showAlert('Số câu chưa đúng', 'Gemini soạn từ 1 đến 30 câu mỗi lần.');
      return;
    }
    setFile(null);
    setReadError(null);
    importState.reset();
    const result = await generateExam({
      topic: topic.trim(),
      count,
      level: genLevel.trim() || undefined,
      listening: genListening,
      notes: genNotes.trim() || undefined,
    });
    if ('data' in result && result.data) {
      setDraft(result.data);
      setTitle(result.data.title);
    }
  };

  const updateQuestion = (index: number, patch: Partial<DraftQuestion>) => {
    setDraft((d) =>
      d
        ? {
            ...d,
            questions: d.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
          }
        : d,
    );
  };

  /** Soạn đề không cần file: bắt đầu với 1 câu trống. */
  const startManual = () => {
    setFile(null);
    setReadError(null);
    importState.reset();
    setDraft({ title: '', questions: [emptyQuestion()], warnings: [] });
    setTitle('');
  };

  const addQuestion = () =>
    setDraft((d) => (d ? { ...d, questions: [...d.questions, emptyQuestion()] } : d));

  const removeQuestion = async (index: number) => {
    const ok = await confirm('Xoá câu hỏi?', `Bỏ câu ${index + 1} khỏi đề này.`, {
      confirmText: 'Xoá',
      destructive: true,
    });
    if (ok)
      setDraft((d) => (d ? { ...d, questions: d.questions.filter((_, i) => i !== index) } : d));
  };

  const resetAll = () => {
    setFile(null);
    setDraft(null);
    setTitle('');
    setDuration('15');
    setDeadline(defaultDeadline());
    importState.reset();
    generateState.reset();
    createState.reset();
  };

  const submit = async () => {
    if (!draft || selectedRoundId == null) return;
    const minutes = Number.parseInt(duration, 10);
    if (!title.trim()) {
      void showAlert('Thiếu tên đề', 'Hãy nhập tên đề trước khi tạo.');
      return;
    }
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) {
      void showAlert('Thời gian chưa đúng', 'Thời gian làm bài từ 1 đến 180 phút.');
      return;
    }
    const problem = firstProblem(draft.questions);
    if (problem) {
      void showAlert('Đề chưa xong', problem);
      return;
    }
    const unchecked = draft.questions.filter((q) => q.answerFromDocument === false).length;
    if (unchecked > 0) {
      const ok = await confirm(
        'Còn câu chưa kiểm tra',
        `${unchecked} câu có đáp án do Gemini tự giải. Vẫn tạo đề?`,
        { confirmText: 'Vẫn tạo' },
      );
      if (!ok) return;
    }
    const result = await createExam({
      roundId: selectedRoundId,
      title: title.trim(),
      durationMinutes: minutes,
      deadline: deadline.trim(),
      questions: draft.questions.map(
        ({
          content,
          choices,
          correctIndex,
          explanation,
          imageUrl,
          audioUrl,
          answerType,
          answerText,
        }) => ({
          content: content.trim(),
          choices: answerType === 'SHORT' ? [] : choices.map((c) => c.trim()),
          correctIndex: answerType === 'SHORT' ? 0 : correctIndex,
          explanation: explanation.trim(),
          imageUrl: imageUrl ?? null,
          audioUrl: audioUrl ?? null,
          answerType: answerType ?? 'CHOICE',
          answerText: answerType === 'SHORT' ? (answerText ?? '').trim() : null,
        }),
      ),
    });
    if ('data' in result && result.data) {
      const created = result.data;
      await showAlert(
        'Đã tạo bài kiểm tra 🎉',
        `"${created.title}" (${created.questionCount} câu, ${created.durationMinutes} phút, hạn ${created.deadline}) đã được giao. Học sinh thấy đề ở mục "Đề kiểm tra giáo viên giao" trên trang chủ.`,
      );
      resetAll();
      // Mở luôn chi tiết đề vừa tạo (Back từ đó về thẳng các tab)
      navigation.replace('ExamDetail', { examId: created.examId, title: created.title });
    }
  };

  const importError = readError ?? queryErrorMessage(importState.error);
  const createError = queryErrorMessage(createState.error);

  return (
    <Screen scroll contentStyle={styles.content}>
      {/* Bước 1: chọn vòng */}
      <Card>
        <Text style={styles.stepTitle}>1. Giao đề vào vòng thi</Text>
        <Text style={styles.hint}>Học sinh làm đề trong vòng đang mở mà bạn chọn.</Text>
        <View style={styles.chips}>
          {openRounds.map((r) => {
            const active = r.id === selectedRoundId;
            return (
              <Pressable
                key={r.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setRoundId(r.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{r.title}</Text>
              </Pressable>
            );
          })}
          {openRounds.length === 0 ? (
            <Text style={styles.hint}>Chưa có vòng nào đang mở.</Text>
          ) : null}
        </View>
      </Card>

      {/* Bước 2: chọn file và cho Gemini đọc */}
      <Card>
        <Text style={styles.stepTitle}>2. Chọn file đề</Text>
        <Text style={styles.hint}>
          PDF, Word (.docx), ảnh chụp đề (JPG/PNG) hoặc .txt — tối đa 8 MB. Đề nên có câu hỏi kèm
          lựa chọn A, B, C, D; nếu có bảng đáp án hoặc đáp án in đậm/gạch chân, Gemini sẽ dùng luôn.
        </Text>
        <Button
          title={file ? 'Chọn file khác' : 'Chọn file đề'}
          variant="secondary"
          onPress={pickFile}
          disabled={importState.isLoading || createState.isLoading}
        />
        {file ? (
          <View style={styles.fileRow}>
            <Ionicons name="document-text" size={22} color={colors.primary} />
            <Text style={styles.fileName} numberOfLines={1}>
              {file.name}
            </Text>
            <Text style={styles.hint}>{formatBytes(file.size)}</Text>
          </View>
        ) : null}

        {importState.isLoading || generateState.isLoading ? (
          <View style={styles.thinkingBox} accessibilityLiveRegion="polite">
            <Float distance={5} duration={900}>
              <Emoji name="owl" size={40} />
            </Float>
            <View style={styles.flex}>
              <Text style={styles.thinkingTitle}>
                {generateState.isLoading
                  ? 'Cú MeMe đang nhờ Gemini soạn đề…'
                  : 'Cú MeMe đang nhờ Gemini đọc đề…'}
              </Text>
              <Text style={styles.hint}>
                {generateState.isLoading
                  ? 'Thường mất 10–40 giây tuỳ số câu.'
                  : 'Thường mất 10–60 giây tuỳ độ dài file.'}
              </Text>
            </View>
          </View>
        ) : file && !draft ? (
          <Button title="Gemini đọc đề" onPress={readWithGemini} />
        ) : null}

        {!draft && !importState.isLoading && !generateState.isLoading ? (
          <Button
            title="Hoặc soạn đề thủ công (không cần file)"
            variant="ghost"
            onPress={startManual}
            disabled={createState.isLoading}
          />
        ) : null}

        {importError ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {importError}
          </Text>
        ) : null}
      </Card>

      {/* Cách khác: Gemini soạn đề mới theo chủ đề */}
      {!draft ? (
        <Card>
          <Text style={styles.stepTitle}>Hoặc: Gemini soạn đề theo chủ đề</Text>
          <Text style={styles.hint}>
            Không có sẵn file? Nhập chủ đề / bài học, Gemini soạn câu trắc nghiệm 4 lựa chọn kèm lời
            giải. Bạn vẫn xem lại và sửa từng câu trước khi tạo đề.
          </Text>
          <TextField
            label="Chủ đề"
            value={topic}
            onChangeText={setTopic}
            placeholder="Vd: Unit 6 – Our School: đồ dùng học tập, thì hiện tại đơn"
            maxLength={300}
          />
          <View style={styles.row}>
            <View style={styles.flex}>
              <TextField
                label="Số câu (1–30)"
                value={genCount}
                onChangeText={(t) => setGenCount(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>
            <View style={styles.flex}>
              <TextField
                label="Khối lớp"
                value={genLevel}
                onChangeText={setGenLevel}
                placeholder="Vd: Lớp 4"
                maxLength={40}
              />
            </View>
          </View>
          <TextField
            label="Yêu cầu thêm (không bắt buộc)"
            value={genNotes}
            onChangeText={setGenNotes}
            placeholder="Vd: nhiều câu điền từ, tránh từ khó"
            maxLength={500}
          />
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.switchLabel}>Có câu nghe</Text>
              <Text style={styles.hint}>Khoảng 1/3 số câu có lời tiếng Anh để máy đọc.</Text>
            </View>
            <Switch
              value={genListening}
              onValueChange={setGenListening}
              accessibilityLabel="Có câu nghe"
            />
          </View>
          <Button
            title="Gemini soạn đề"
            onPress={() => void generateWithGemini()}
            loading={generateState.isLoading}
            disabled={importState.isLoading || createState.isLoading}
          />
          {generateState.error ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {queryErrorMessage(generateState.error)}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* Bước 3: xem lại bản nháp */}
      {draft ? (
        // Trượt nhẹ từ dưới lên (không dùng PopIn: phóng to cả khối dài sẽ làm nội dung nhảy chỗ)
        <Animated.View entering={listEntering(0)} style={styles.draft}>
          <Text style={styles.stepTitle}>3. Xem lại và tạo bài kiểm tra</Text>
          <Text style={styles.hint}>
            {draft.provider
              ? `${generateState.isSuccess ? 'Gemini soạn' : 'Đọc được'} ${draft.questions.length} câu${draft.provider === 'gemini' ? ' bằng Gemini AI' : ' (chế độ mock)'}. `
              : 'Soạn đề thủ công. '}
            Sửa nội dung, lựa chọn, đáp án đúng; có thể thêm ảnh (câu hình) hoặc audio (câu nghe)
            cho từng câu.
          </Text>

          {draft.warnings.map((w) => (
            <View key={w} style={styles.warning}>
              <Ionicons name="alert-circle" size={18} color={colors.warning} />
              <Text style={styles.warningText}>{w}</Text>
            </View>
          ))}

          <Card>
            <TextField label="Tên đề" value={title} onChangeText={setTitle} maxLength={180} />
            <View style={styles.row}>
              <View style={styles.flex}>
                <TextField
                  label="Thời gian (phút)"
                  value={duration}
                  onChangeText={(t) => setDuration(t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  maxLength={3}
                />
              </View>
              <View style={styles.flex}>
                <TextField
                  label="Hạn nộp"
                  value={deadline}
                  onChangeText={setDeadline}
                  maxLength={20}
                />
              </View>
            </View>
          </Card>

          {draft.questions.map((q, qi) => (
            <DraftQuestionCard
              key={qi}
              question={q}
              index={qi}
              onChange={(patch) => updateQuestion(qi, patch)}
              onRemove={() => void removeQuestion(qi)}
              disabled={createState.isLoading}
            />
          ))}

          {draft.questions.length < MAX_QUESTIONS ? (
            <Button
              title="+ Thêm câu hỏi"
              variant="secondary"
              onPress={addQuestion}
              disabled={createState.isLoading}
            />
          ) : null}

          {createError ? <Text style={styles.error}>{createError}</Text> : null}
          <Button
            title={`Tạo bài kiểm tra (${draft.questions.length} câu)`}
            onPress={submit}
            loading={createState.isLoading}
            disabled={draft.questions.length === 0 || selectedRoundId == null}
          />
          <Button
            title="Huỷ, làm lại từ đầu"
            variant="ghost"
            onPress={resetAll}
            disabled={createState.isLoading}
          />
        </Animated.View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
    gap: spacing.md,
  },
  stepTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  chipText: {
    fontSize: 14,
    color: colors.text,
  },
  chipTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
  },
  fileName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  thinkingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: '#FFF7ED',
    borderWidth: 1.5,
    borderColor: '#FED7AA',
  },
  thinkingTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#9A3412',
  },
  error: {
    fontSize: 14,
    color: colors.danger,
  },
  draft: {
    gap: spacing.md,
  },
  warning: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    color: '#92400E',
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  flex: {
    flex: 1,
  },
});
