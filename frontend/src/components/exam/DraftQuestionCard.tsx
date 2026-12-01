import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { queryErrorMessage, useUploadMediaMutation } from '../../store/api';
import { colors, radius, spacing } from '../../theme';
import type { DraftQuestion } from '../../types';
import { base64Bytes, readPickedFileBase64, stripDataUrl } from '../../utils/fileBase64';
import { formatBytes, resolveMediaUri, speechTextOf } from '../../utils/media';
import AudioPlayer from '../AudioPlayer';
import Card from '../Card';

const LETTERS = ['A', 'B', 'C', 'D'];
const MIN_CHOICES = 2;
const MAX_CHOICES = 4;
/** Khớp giới hạn ở backend (MediaStore): ảnh 3 MB, audio 10 MB. */
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const AUDIO_TYPES = ['audio/*'];

type Props = {
  question: DraftQuestion;
  index: number;
  onChange: (patch: Partial<DraftQuestion>) => void;
  onRemove: () => void;
  disabled?: boolean;
};

/**
 * Thẻ soạn một câu hỏi: sửa nội dung, các lựa chọn (2–4), đáp án đúng, lời giải,
 * và gắn ẢNH (thư viện ảnh) hoặc AUDIO (file mp3/m4a…) cho câu. File được tải lên backend ngay khi chọn,
 * câu hỏi chỉ giữ chuỗi "media:<id>".
 */
export default function DraftQuestionCard({
  question: q,
  index,
  onChange,
  onRemove,
  disabled,
}: Props) {
  const [upload] = useUploadMediaMutation();
  const [uploading, setUploading] = useState<'IMAGE' | 'AUDIO' | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const imageUri = resolveMediaUri(q.imageUrl);
  const audioUri = resolveMediaUri(q.audioUrl);
  const speechText = speechTextOf(q.audioUrl);
  const isShort = q.answerType === 'SHORT';
  const kindLabel =
    (q.audioUrl ? 'Câu nghe · ' : q.imageUrl ? 'Câu hình · ' : '') +
    (isShort ? 'Tự luận ngắn' : 'Trắc nghiệm');

  const send = async (
    kind: 'IMAGE' | 'AUDIO',
    fileName: string,
    mimeType: string,
    base64: string,
  ) => {
    const bytes = base64Bytes(base64);
    const limit = kind === 'AUDIO' ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
    if (bytes > limit) {
      setMediaError(
        `${kind === 'AUDIO' ? 'Audio' : 'Ảnh'} ${formatBytes(bytes)} — tối đa ${formatBytes(limit)}.`,
      );
      return;
    }
    setUploading(kind);
    const result = await upload({ fileName, mimeType, dataBase64: stripDataUrl(base64) });
    setUploading(null);
    if ('data' in result && result.data) {
      if (result.data.kind !== kind) {
        setMediaError(kind === 'AUDIO' ? 'File này không phải audio.' : 'File này không phải ảnh.');
        return;
      }
      onChange(kind === 'AUDIO' ? { audioUrl: result.data.url } : { imageUrl: result.data.url });
    } else {
      setMediaError(queryErrorMessage(result.error) ?? 'Không tải được file lên.');
    }
  };

  const pickImage = async () => {
    setMediaError(null);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6, // nén bớt: ảnh chụp điện thoại thường vài MB
      base64: true,
    });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    if (!asset.base64) {
      setMediaError('Không đọc được ảnh này, hãy chọn ảnh khác.');
      return;
    }
    await send('IMAGE', asset.fileName ?? 'anh.jpg', asset.mimeType ?? 'image/jpeg', asset.base64);
  };

  const pickAudio = async () => {
    setMediaError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: AUDIO_TYPES,
      copyToCacheDirectory: true,
      base64: true,
    });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    if (asset.size && asset.size > MAX_AUDIO_BYTES) {
      setMediaError(`Audio ${formatBytes(asset.size)} — tối đa ${formatBytes(MAX_AUDIO_BYTES)}.`);
      return;
    }
    let base64: string;
    try {
      base64 = await readPickedFileBase64(asset);
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : 'Không đọc được file audio.');
      return;
    }
    await send('AUDIO', asset.name, asset.mimeType ?? 'audio/mpeg', base64);
  };

  const setChoice = (ci: number, text: string) =>
    onChange({ choices: q.choices.map((c, i) => (i === ci ? text : c)) });

  const removeChoice = (ci: number) => {
    const choices = q.choices.filter((_, i) => i !== ci);
    // Giữ đáp án đúng trỏ vào cùng lựa chọn sau khi xoá
    const correctIndex =
      ci === q.correctIndex ? 0 : ci < q.correctIndex ? q.correctIndex - 1 : q.correctIndex;
    onChange({ choices, correctIndex });
  };

  const busy = disabled || uploading != null;

  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.number}>Câu {index + 1}</Text>
        <View style={styles.kindPill}>
          <Text style={styles.kindText}>{kindLabel}</Text>
        </View>
        {q.answerFromDocument === false ? (
          <View style={styles.aiBadge}>
            <Text style={styles.aiBadgeText}>Gemini tự giải — kiểm tra lại</Text>
          </View>
        ) : null}
        <View style={styles.flex} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Xoá câu ${index + 1}`}
          hitSlop={8}
          onPress={onRemove}
          disabled={busy}
        >
          <Ionicons name="trash-outline" size={20} color={colors.danger} />
        </Pressable>
      </View>

      <TextInput
        style={styles.input}
        value={q.content}
        onChangeText={(t) => onChange({ content: t })}
        placeholder="Nội dung câu hỏi, vd: Nghe và chọn từ đúng…"
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={1000}
        accessibilityLabel={`Nội dung câu ${index + 1}`}
      />

      {/* Dạng trả lời: chọn đáp án hoặc tự gõ câu trả lời ngắn (AI chấm theo nghĩa) */}
      <View
        style={styles.typeRow}
        accessibilityRole="radiogroup"
        accessibilityLabel="Dạng câu trả lời"
      >
        {(
          [
            ['CHOICE', 'Trắc nghiệm', 'list-outline'],
            ['SHORT', 'Tự luận ngắn', 'create-outline'],
          ] as const
        ).map(([value, label, icon]) => {
          const active = (q.answerType ?? 'CHOICE') === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() =>
                onChange(
                  value === 'SHORT'
                    ? { answerType: 'SHORT', answerFromDocument: true }
                    : {
                        answerType: 'CHOICE',
                        // Câu tự luận cũ không có lựa chọn → tạo sẵn 4 ô trống
                        ...(q.choices.length < 2
                          ? { choices: ['', '', '', ''], correctIndex: 0 }
                          : {}),
                      },
                )
              }
              disabled={busy}
              style={[styles.typeOption, active && styles.typeOptionActive]}
            >
              <Ionicons name={icon} size={16} color={active ? colors.primary : colors.textMuted} />
              <Text style={[styles.typeText, active && styles.typeTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Ảnh / audio đính kèm */}
      {imageUri ? (
        <View style={styles.media}>
          <Image
            source={{ uri: imageUri }}
            style={styles.image}
            contentFit="contain"
            accessibilityLabel={`Ảnh minh hoạ câu ${index + 1}`}
          />
          <View style={styles.mediaActions}>
            <SmallAction icon="image-outline" label="Đổi ảnh" onPress={pickImage} disabled={busy} />
            <SmallAction
              icon="close-circle-outline"
              label="Bỏ ảnh"
              danger
              onPress={() => onChange({ imageUrl: null })}
              disabled={busy}
            />
          </View>
        </View>
      ) : null}
      {speechText != null ? (
        <View style={styles.media}>
          <Text style={styles.hint}>
            Lời đọc bằng giọng máy (tiếng Anh) — học sinh bấm nghe như audio thường:
          </Text>
          <TextInput
            style={styles.input}
            value={speechText}
            onChangeText={(t) => onChange({ audioUrl: `tts:${t}` })}
            placeholder="Vd: Hi, I'm Tom. I love listening to music after school."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={600}
            accessibilityLabel={`Lời đọc của câu ${index + 1}`}
          />
          {speechText.trim() ? (
            <AudioPlayer key="tts" uri={`tts:${speechText}`} label="Nghe thử giọng máy" />
          ) : null}
          <View style={styles.mediaActions}>
            <SmallAction
              icon="close-circle-outline"
              label="Bỏ lời đọc"
              danger
              onPress={() => onChange({ audioUrl: null })}
              disabled={busy}
            />
          </View>
        </View>
      ) : audioUri ? (
        <View style={styles.media}>
          <AudioPlayer key={audioUri} uri={audioUri} />
          <View style={styles.mediaActions}>
            <SmallAction
              icon="musical-notes-outline"
              label="Đổi audio"
              onPress={pickAudio}
              disabled={busy}
            />
            <SmallAction
              icon="close-circle-outline"
              label="Bỏ audio"
              danger
              onPress={() => onChange({ audioUrl: null })}
              disabled={busy}
            />
          </View>
        </View>
      ) : null}
      {!imageUri || !audioUri ? (
        <View style={styles.mediaActions}>
          {!imageUri ? (
            <SmallAction
              icon="image-outline"
              label="Thêm ảnh"
              onPress={pickImage}
              disabled={busy}
            />
          ) : null}
          {!audioUri ? (
            <>
              <SmallAction
                icon="musical-notes-outline"
                label="Thêm audio"
                onPress={pickAudio}
                disabled={busy}
              />
              <SmallAction
                icon="chatbubble-ellipses-outline"
                label="Gõ lời đọc (giọng máy)"
                onPress={() => onChange({ audioUrl: 'tts:' })}
                disabled={busy}
              />
            </>
          ) : null}
        </View>
      ) : null}
      {uploading ? (
        <View style={styles.uploading} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.hint}>Đang tải {uploading === 'AUDIO' ? 'audio' : 'ảnh'} lên…</Text>
        </View>
      ) : null}
      {mediaError ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {mediaError}
        </Text>
      ) : null}

      {isShort ? (
        <View style={styles.media}>
          <Text style={styles.hint}>
            Đáp án mẫu — mỗi dòng một cách trả lời được chấp nhận. AI chấm theo nghĩa: học sinh diễn
            đạt khác, sai chính tả nhỏ vẫn được tính đúng.
          </Text>
          <TextInput
            style={styles.input}
            value={q.answerText ?? ''}
            onChangeText={(t) => onChange({ answerText: t })}
            placeholder={'Vd: canteen\nschool canteen'}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={1000}
            accessibilityLabel={`Đáp án mẫu của câu ${index + 1}`}
          />
        </View>
      ) : null}

      {/* Các lựa chọn: chạm chữ cái để chọn đáp án đúng */}
      {isShort ? null : <Text style={styles.hint}>Chạm chữ cái để chọn đáp án đúng.</Text>}
      {(isShort ? [] : q.choices).map((choice, ci) => {
        const correct = ci === q.correctIndex;
        return (
          <View key={ci} style={[styles.choice, correct && styles.choiceCorrect]}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: correct }}
              accessibilityLabel={`Chọn ${LETTERS[ci]} là đáp án đúng`}
              hitSlop={6}
              onPress={() => onChange({ correctIndex: ci, answerFromDocument: true })}
              style={[styles.letter, correct && styles.letterCorrect]}
            >
              <Text style={[styles.letterText, correct && styles.letterTextCorrect]}>
                {LETTERS[ci]}
              </Text>
            </Pressable>
            <TextInput
              style={styles.choiceInput}
              value={choice}
              onChangeText={(t) => setChoice(ci, t)}
              placeholder={`Lựa chọn ${LETTERS[ci]}`}
              placeholderTextColor={colors.textMuted}
              maxLength={500}
              accessibilityLabel={`Lựa chọn ${LETTERS[ci]} của câu ${index + 1}`}
            />
            {correct ? <Ionicons name="checkmark-circle" size={20} color={colors.success} /> : null}
            {q.choices.length > MIN_CHOICES ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Xoá lựa chọn ${LETTERS[ci]}`}
                hitSlop={8}
                onPress={() => removeChoice(ci)}
              >
                <Ionicons name="close" size={18} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {!isShort && q.choices.length < MAX_CHOICES ? (
        <SmallAction
          icon="add-circle-outline"
          label="Thêm lựa chọn"
          onPress={() => onChange({ choices: [...q.choices, ''] })}
        />
      ) : null}

      <TextInput
        style={[styles.input, styles.explanation]}
        value={q.explanation}
        onChangeText={(t) => onChange({ explanation: t })}
        placeholder="💡 Lời giải (không bắt buộc) — học sinh xem sau khi nộp bài"
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={1000}
        accessibilityLabel={`Lời giải câu ${index + 1}`}
      />
    </Card>
  );
}

function SmallAction({
  icon,
  label,
  onPress,
  danger,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const color = danger ? colors.danger : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.action, (pressed || disabled) && styles.actionDim]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  typeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  typeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  typeOptionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  typeText: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: '600',
  },
  typeTextActive: {
    color: colors.primary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  number: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  kindPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
  },
  kindText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  aiBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: '#FFEDD5',
  },
  aiBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C2410C',
  },
  flex: {
    flex: 1,
  },
  input: {
    fontSize: 15,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
    minHeight: 44,
    textAlignVertical: 'top',
  },
  explanation: {
    fontSize: 13,
  },
  media: {
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  image: {
    width: '100%',
    height: 180,
    borderRadius: radius.md,
  },
  mediaActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    minHeight: 36,
  },
  actionDim: {
    opacity: 0.5,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  uploading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    minHeight: 48,
  },
  choiceCorrect: {
    borderColor: colors.success,
    backgroundColor: colors.successLight,
  },
  letter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  letterCorrect: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  letterText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  letterTextCorrect: {
    color: colors.white,
  },
  choiceInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    paddingVertical: 8,
  },
});
