import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../../theme';
import type { ExamSettings, ReviewPolicy, ScorePolicy } from '../../types';
import ExamClassesCard from './ExamClassesCard';
import { ChoiceList, DateTimeField, FormCard, Stepper, SwitchRow } from './form';
import { SectionHeader } from './ui';

/**
 * Loại đề đang cài đặt:
 * - `teacher`: đề giáo viên giao — chỉnh mọi thứ (lớp, ẩn/hiện, lịch, số lần làm…);
 * - `round`: một bài của vòng thi — luôn hiện, 1 lần làm chính thức; còn lại như đề giáo viên;
 * - `roundAll`: cài đặt chung áp dụng cho mọi bài của một vòng (màn Sửa vòng của quản trị viên).
 */
export type SettingsKind = 'teacher' | 'round' | 'roundAll';

const fmt = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Tóm tắt bằng lời thường: học sinh sẽ trải nghiệm đề (hoặc các bài của vòng) thế nào. */
export function summarizeSettings(
  f: ExamSettings & { durationMinutes?: number },
  kind: SettingsKind,
): string[] {
  const lines: string[] = [];
  const teacherExam = kind === 'teacher';
  if (teacherExam && !f.visible) {
    lines.push('Đề đang ẩn: học sinh chưa thấy đề này.');
  } else {
    if (!teacherExam) lines.push('Mở theo tiến độ vòng: làm xong bài trước mới tới bài sau.');
    lines.push(f.openAt ? `Mở cho làm từ ${fmt(f.openAt)}.` : 'Mở cho làm ngay khi tới lượt.');
    lines.push(
      f.closeAt
        ? `Hạn nộp: ${fmt(f.closeAt)} (sau đó không làm chính thức được nữa${teacherExam ? '' : ' — học sinh chưa làm sẽ không hoàn thành được vòng'}).`
        : 'Không có hạn nộp.',
    );
    const shuffle = [f.shuffleQuestions && 'xáo câu hỏi', f.shuffleChoices && 'xáo đáp án']
      .filter(Boolean)
      .join(' và ');
    const duration = f.durationMinutes ? `Làm trong ${f.durationMinutes} phút, ` : '';
    const attempts = teacherExam ? `tối đa ${f.maxAttempts} lần` : 'làm chính thức 1 lần';
    const text = `${duration}${attempts}${shuffle ? ', ' + shuffle : ''}.`;
    lines.push(text.charAt(0).toUpperCase() + text.slice(1));
  }
  lines.push(
    f.scorePolicy === 'IMMEDIATE'
      ? 'Thấy điểm ngay khi nộp.'
      : f.scorePolicy === 'AFTER_CLOSE'
        ? `Thấy điểm sau khi đóng đề${f.closeAt ? ` (${fmt(f.closeAt)})` : ''}.`
        : 'Không thấy điểm (chỉ giáo viên / quản trị viên xem).',
  );
  lines.push(
    f.reviewPolicy === 'NEVER'
      ? 'Không được xem lại đáp án, lời giải.'
      : f.reviewPolicy === 'IMMEDIATE'
        ? 'Xem lại đáp án, lời giải ngay sau khi nộp.'
        : f.reviewPolicy === 'AFTER_CLOSE'
          ? 'Xem lại đáp án, lời giải sau khi đóng đề.'
          : `Xem lại đáp án, lời giải từ ${fmt(f.reviewAt)}.`,
  );
  lines.push(
    f.allowPractice ? 'Được ôn tập lại sau khi được xem lại bài.' : 'Không được ôn tập lại.',
  );
  if (f.preventScreenshot) {
    lines.push('Không chụp / quay được màn hình khi làm bài (điện thoại).');
  }
  if (f.maxLeaves > 0) {
    lines.push(`Bị tự nộp bài nếu rời ứng dụng quá ${f.maxLeaves} lần.`);
  }
  return lines;
}

/** Kiểm tra trước khi lưu (máy chủ kiểm tra lại); trả câu báo lỗi hoặc null. */
export function validateSettings(f: ExamSettings): string | null {
  if (f.openAt && f.closeAt && new Date(f.closeAt) <= new Date(f.openAt)) {
    return 'Thời điểm đóng đề phải sau thời điểm mở đề.';
  }
  if ((f.scorePolicy === 'AFTER_CLOSE' || f.reviewPolicy === 'AFTER_CLOSE') && !f.closeAt) {
    return 'Chọn “sau khi đóng đề” thì cần đặt thời điểm đóng đề.';
  }
  if (f.reviewPolicy === 'AFTER_TIME' && !f.reviewAt) {
    return 'Hãy chọn thời điểm cho xem lại bài.';
  }
  return null;
}

/**
 * Các mục cài đặt dùng chung cho màn Cài đặt đề (giáo viên / quản trị viên) và phần "Cài đặt chung cho các bài"
 * ở màn Sửa vòng: lớp + hiển thị (chỉ đề giáo viên), lịch, kết quả, nâng cao, chống gian lận, tóm tắt.
 */
export default function ExamSettingsFields<T extends ExamSettings & { durationMinutes?: number }>({
  form,
  onChange,
  kind,
  examId,
}: {
  form: T;
  onChange: (next: T) => void;
  kind: SettingsKind;
  /** Đề giáo viên: để hiện mục giao cho lớp */
  examId?: number;
}) {
  const teacherExam = kind === 'teacher';
  const set = <K extends keyof T>(key: K, value: T[K]) => onChange({ ...form, [key]: value });

  const setScorePolicy = (v: ScorePolicy) =>
    onChange({ ...form, scorePolicy: v, reviewPolicy: v === 'HIDDEN' ? 'NEVER' : form.reviewPolicy });

  const setCloseAt = (v: string | null) =>
    onChange({
      ...form,
      closeAt: v,
      // Bỏ giờ đóng thì các lựa chọn "sau khi đóng đề" không còn ý nghĩa → về "ngay sau khi nộp"
      ...(v
        ? {}
        : {
            scorePolicy: form.scorePolicy === 'AFTER_CLOSE' ? 'IMMEDIATE' : form.scorePolicy,
            reviewPolicy: form.reviewPolicy === 'AFTER_CLOSE' ? 'IMMEDIATE' : form.reviewPolicy,
          }),
    });

  const closeLocked = !form.closeAt;
  const reviewOptions: { value: ReviewPolicy; label: string; hint?: string; disabled?: boolean }[] =
    [
      { value: 'IMMEDIATE', label: 'Ngay sau khi nộp', disabled: form.scorePolicy === 'HIDDEN' },
      {
        value: 'AFTER_CLOSE',
        label: 'Sau khi đóng đề',
        hint: closeLocked ? 'Cần đặt thời điểm đóng đề' : undefined,
        disabled: closeLocked || form.scorePolicy === 'HIDDEN',
      },
      { value: 'AFTER_TIME', label: 'Từ một thời điểm', disabled: form.scorePolicy === 'HIDDEN' },
      { value: 'NEVER', label: 'Không cho xem lại' },
    ];
  const summary = summarizeSettings(form, kind);

  return (
    <>
      {teacherExam && examId != null ? (
        <>
          <SectionHeader title="Lớp học" />
          <ExamClassesCard examId={examId} />
        </>
      ) : null}

      <SectionHeader title={teacherExam ? 'Hiển thị & lịch' : 'Lịch'} />
      <FormCard>
        {teacherExam ? (
          <SwitchRow
            label="Hiện với học sinh"
            hint={form.visible ? 'Học sinh thấy đề ở trang chủ' : 'Đang ẩn — chuẩn bị xong rồi hãy bật'}
            value={form.visible}
            onChange={(v) => set('visible', v as T['visible'])}
          />
        ) : null}
        <DateTimeField
          label={teacherExam ? 'Mở đề lúc' : 'Mở bài lúc'}
          hint={
            teacherExam
              ? 'Trước giờ này học sinh thấy đề nhưng chưa làm được'
              : 'Trước giờ này học sinh chưa làm được, kể cả khi đã tới lượt'
          }
          value={form.openAt}
          onChange={(v) => set('openAt', v as T['openAt'])}
          emptyLabel="mở ngay"
          quick={[
            { label: 'Bây giờ', minutes: 0 },
            { label: '+1 giờ', minutes: 60 },
            { label: 'Ngày mai', minutes: 24 * 60 },
          ]}
        />
        <DateTimeField
          label="Đóng lúc (hạn nộp)"
          hint={
            teacherExam
              ? 'Sau giờ này không làm chính thức được nữa'
              : 'Sau giờ này không làm chính thức được nữa — học sinh chưa làm sẽ không hoàn thành được vòng'
          }
          value={form.closeAt}
          onChange={setCloseAt}
          emptyLabel="không có hạn"
          quick={[
            { label: '+1 giờ', minutes: 60 },
            { label: '+1 ngày', minutes: 24 * 60 },
            { label: '+7 ngày', minutes: 7 * 24 * 60 },
          ]}
        />
      </FormCard>

      <SectionHeader title="Kết quả" />
      <FormCard>
        <ChoiceList<ScorePolicy>
          label="Học sinh xem điểm"
          value={form.scorePolicy}
          onChange={setScorePolicy}
          options={[
            { value: 'IMMEDIATE', label: 'Ngay sau khi nộp' },
            {
              value: 'AFTER_CLOSE',
              label: 'Sau khi đóng đề',
              hint: closeLocked ? 'Cần đặt thời điểm đóng đề' : undefined,
              disabled: closeLocked,
            },
            {
              value: 'HIDDEN',
              label: 'Không cho xem',
              hint: teacherExam ? 'Chỉ giáo viên thấy điểm' : 'Chỉ quản trị viên thấy điểm',
            },
          ]}
        />
        <ChoiceList<ReviewPolicy>
          label="Học sinh xem lại bài (đáp án đúng, lời giải)"
          value={form.reviewPolicy}
          onChange={(v) => set('reviewPolicy', v as T['reviewPolicy'])}
          options={reviewOptions}
        />
        {form.reviewPolicy === 'AFTER_TIME' ? (
          <DateTimeField
            label="Cho xem lại từ"
            value={form.reviewAt}
            onChange={(v) => set('reviewAt', v as T['reviewAt'])}
            emptyLabel="chưa chọn"
          />
        ) : null}
      </FormCard>

      <SectionHeader title="Nâng cao" />
      <FormCard>
        <Stepper
          label="Số lần làm tối đa"
          hint={
            teacherExam
              ? 'Tính bài làm chính thức, không tính ôn tập'
              : 'Bài của vòng thi: 1 lần (điểm vòng và XP tính theo lần này)'
          }
          value={teacherExam ? form.maxAttempts : 1}
          onChange={(v) => set('maxAttempts', v as T['maxAttempts'])}
          min={1}
          max={10}
          disabled={!teacherExam}
        />
        <SwitchRow
          label="Xáo trộn thứ tự câu hỏi"
          hint="Mỗi lượt làm một thứ tự khác"
          value={form.shuffleQuestions}
          onChange={(v) => set('shuffleQuestions', v as T['shuffleQuestions'])}
        />
        <SwitchRow
          label="Xáo trộn thứ tự đáp án"
          value={form.shuffleChoices}
          onChange={(v) => set('shuffleChoices', v as T['shuffleChoices'])}
        />
        <SwitchRow
          label="Cho ôn tập sau khi nộp"
          hint="Làm lại không tính điểm, khi đã được xem lại bài"
          value={form.allowPractice}
          onChange={(v) => set('allowPractice', v as T['allowPractice'])}
        />
      </FormCard>

      <SectionHeader title="Chống gian lận" />
      <FormCard>
        <SwitchRow
          label="Chặn chụp / quay màn hình"
          hint="Chỉ có tác dụng trên điện thoại (Android, iOS)"
          value={form.preventScreenshot}
          onChange={(v) => set('preventScreenshot', v as T['preventScreenshot'])}
        />
        <Stepper
          label="Tự nộp khi rời ứng dụng quá"
          hint={
            form.maxLeaves === 0
              ? '0 = không tự nộp, chỉ ghi số lần rời để giáo viên / quản trị viên xem'
              : `Rời ứng dụng lần thứ ${form.maxLeaves + 1} thì bài tự nộp`
          }
          value={form.maxLeaves}
          onChange={(v) => set('maxLeaves', v as T['maxLeaves'])}
          min={0}
          max={10}
          unit="lần"
        />
      </FormCard>

      <View style={styles.summary} accessibilityLabel={`Tóm tắt: ${summary.join(' ')}`}>
        <Text style={styles.summaryTitle}>
          {kind === 'roundAll' ? 'Ở mọi bài của vòng, học sinh sẽ:' : 'Học sinh sẽ:'}
        </Text>
        {summary.map((l) => (
          <Text key={l} style={styles.summaryLine}>
            • {l}
          </Text>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  summary: {
    gap: 4,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
  },
  summaryTitle: { fontSize: 14, fontWeight: '700', color: colors.primaryDark },
  summaryLine: { fontSize: 14, color: colors.text, lineHeight: 20 },
});
