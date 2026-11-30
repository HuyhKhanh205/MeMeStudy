/**
 * Thành phần biểu mẫu tối giản cho giáo viên: chọn một trong nhiều (radio), công tắc, tăng/giảm số,
 * nhập ngày giờ (dd/mm/yyyy hh:mm, kèm nút nhanh) — dùng ở màn Cài đặt đề.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors, radius, spacing } from '../../theme';
import type { ExamStatus } from '../../types';
import { Badge, type Tone } from './ui';

/** Khung trắng chứa các dòng cài đặt, có tiêu đề nhỏ. */
export function FormCard({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function FieldLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <View style={styles.labelBox}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Chọn một trong nhiều (radio dọc). Lựa chọn bị khoá hiện mờ kèm lý do. */
export function ChoiceList<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint?: string; disabled?: boolean }[];
}) {
  return (
    <View style={styles.block} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <FieldLabel label={label} />
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: o.disabled }}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.choice,
              active && styles.choiceActive,
              pressed && styles.pressed,
              o.disabled && styles.disabled,
            ]}
          >
            <View style={[styles.radio, active && styles.radioActive]}>
              {active ? <View style={styles.radioDot} /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{o.label}</Text>
              {o.hint ? <Text style={styles.hint}>{o.hint}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Dòng bật / tắt. */
export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.switchRow, disabled && styles.disabled]}>
      <FieldLabel label={label} hint={hint} />
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ true: colors.primary, false: '#CBD5E1' }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/** Tăng / giảm một số nguyên trong khoảng [min, max]. */
export function Stepper({
  label,
  hint,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  disabled,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
}) {
  // Bản nháp khi đang gõ; null = hiện đúng giá trị hiện tại
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const commit = () => {
    if (draft == null) return;
    const n = Number.parseInt(draft, 10);
    onChange(Number.isFinite(n) ? clamp(n) : value);
    setDraft(null);
  };
  return (
    <View style={[styles.switchRow, disabled && styles.disabled]}>
      <FieldLabel label={label} hint={hint} />
      <View style={styles.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Giảm ${label}`}
          disabled={disabled || value <= min}
          onPress={() => onChange(clamp(value - step))}
          style={styles.stepBtn}
          hitSlop={6}
        >
          <Ionicons name="remove" size={18} color={value <= min ? '#CBD5E1' : colors.text} />
        </Pressable>
        <TextInput
          style={styles.stepInput}
          value={draft ?? String(value)}
          onChangeText={(t) => setDraft(t.replace(/[^0-9]/g, ''))}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType="number-pad"
          maxLength={3}
          editable={!disabled}
          accessibilityLabel={label}
        />
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tăng ${label}`}
          disabled={disabled || value >= max}
          onPress={() => onChange(clamp(value + step))}
          style={styles.stepBtn}
          hitSlop={6}
        >
          <Ionicons name="add" size={18} color={value >= max ? '#CBD5E1' : colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO → "dd/mm/yyyy hh:mm" theo giờ của máy. */
export function toInputText(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "dd/mm/yyyy hh:mm" (giờ của máy) → ISO; sai định dạng → undefined; rỗng → null. */
export function fromInputText(text: string): string | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(t);
  if (!m) return undefined;
  const [day, month, year, hour = '0', minute = '0'] = m.slice(1).map((x) => x ?? '0');
  const d = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  if (d.getDate() !== Number(day) || d.getMonth() !== Number(month) - 1 || Number(hour) > 23)
    return undefined;
  return d.toISOString();
}

/** Thời điểm "đẹp" sắp tới: làm tròn lên 5 phút, cộng thêm `addMinutes`. */
function soon(addMinutes: number): string {
  const d = new Date(Date.now() + addMinutes * 60_000);
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5);
  return d.toISOString();
}

/**
 * Nhập ngày giờ dạng "dd/mm/yyyy hh:mm" (giờ của máy) + các nút nhanh. Không dùng thư viện lịch để chạy giống
 * nhau trên Android / iOS / web. `value` là ISO hoặc null (không đặt).
 */
export function DateTimeField({
  label,
  hint,
  value,
  onChange,
  emptyLabel,
  quick = [
    { label: '+1 giờ', minutes: 60 },
    { label: '+1 ngày', minutes: 24 * 60 },
    { label: '+7 ngày', minutes: 7 * 24 * 60 },
  ],
  disabled,
}: {
  label: string;
  hint?: string;
  value: string | null;
  onChange: (iso: string | null) => void;
  emptyLabel: string;
  quick?: { label: string; minutes: number }[];
  disabled?: boolean;
}) {
  // Bản nháp khi đang gõ; null = hiện đúng giá trị hiện tại
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const commit = () => {
    if (draft == null) return;
    const parsed = fromInputText(draft);
    if (parsed === undefined) {
      setError('Nhập theo dạng ngày/tháng/năm giờ:phút, ví dụ 05/12/2026 08:00.');
      return;
    }
    setError(null);
    setDraft(null);
    onChange(parsed);
  };
  const pick = (iso: string | null) => {
    setDraft(null);
    setError(null);
    onChange(iso);
  };

  return (
    <View style={[styles.block, disabled && styles.disabled]}>
      <FieldLabel label={label} hint={hint} />
      <View style={[styles.dateBox, error ? styles.dateBoxError : null]}>
        <Ionicons name="calendar-outline" size={18} color={colors.textMuted} />
        <TextInput
          style={styles.dateInput}
          value={draft ?? toInputText(value)}
          onChangeText={setDraft}
          onBlur={commit}
          onSubmitEditing={commit}
          placeholder={`dd/mm/yyyy hh:mm — để trống: ${emptyLabel}`}
          placeholderTextColor="#94A3B8"
          editable={!disabled}
          accessibilityLabel={label}
          autoCorrect={false}
        />
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xoá ${label}`}
            onPress={() => pick(null)}
            disabled={disabled}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={18} color="#94A3B8" />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.quickRow}>
        {quick.map((q) => (
          <Pressable
            key={q.label}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${q.label}`}
            disabled={disabled}
            onPress={() => pick(soon(q.minutes))}
            style={({ pressed }) => [styles.quick, pressed && styles.pressed]}
          >
            <Text style={styles.quickText}>{q.label}</Text>
          </Pressable>
        ))}
        {!value ? <Text style={styles.hint}>Đang: {emptyLabel}</Text> : null}
      </View>
    </View>
  );
}

const STATUS: Record<
  ExamStatus,
  {
    label: string;
    tone: Tone;
    icon: 'eye-off-outline' | 'time-outline' | 'radio-button-on' | 'lock-closed-outline';
  }
> = {
  HIDDEN: { label: 'Đang ẩn', tone: 'neutral', icon: 'eye-off-outline' },
  SCHEDULED: { label: 'Chờ mở', tone: 'warning', icon: 'time-outline' },
  OPEN: { label: 'Đang mở', tone: 'success', icon: 'radio-button-on' },
  CLOSED: { label: 'Đã đóng', tone: 'danger', icon: 'lock-closed-outline' },
};

/** Nhãn trạng thái đề: Đang ẩn / Chờ mở / Đang mở / Đã đóng. */
export function StatusBadge({ status }: { status?: ExamStatus }) {
  if (!status) return null;
  const s = STATUS[status];
  return <Badge label={s.label} tone={s.tone} icon={s.icon} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  block: { gap: spacing.sm },
  flex: { flex: 1 },
  labelBox: { flex: 1, gap: 2 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  error: { fontSize: 13, color: colors.danger },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 44,
  },
  choiceActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  choiceText: { fontSize: 14, color: colors.text },
  choiceTextActive: { fontWeight: '700', color: colors.primaryDark },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInput: {
    width: 52,
    height: 36,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  unit: { fontSize: 13, color: colors.textMuted },
  dateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateBoxError: { borderColor: colors.danger },
  dateInput: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: 10 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  quick: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F8FAFC',
  },
  quickText: { fontSize: 13, fontWeight: '600', color: colors.text },
});
