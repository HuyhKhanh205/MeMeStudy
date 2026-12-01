import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WoodLabel } from '../game';
import { gameFonts, gameGradients, spacing } from '../../theme';
import type { TeacherAssignment } from '../../services/mock/data';

/** "2026-12-01T01:00:00Z" → "08:00 01/12" (giờ máy). */
function when(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}

/** Theo cài đặt đề của giáo viên: lúc này học sinh bắt đầu làm được không, và vì sao không. */
function availability(item: TeacherAssignment): { canStart: boolean; reason?: string } {
  const used = item.attemptsUsed ?? 0;
  const max = item.maxAttempts ?? 1;
  if (item.status === 'HIDDEN') return { canStart: false, reason: 'Đang tạm ẩn' };
  if (item.status === 'SCHEDULED')
    return { canStart: false, reason: `Mở lúc ${when(item.openAt)}` };
  if (item.status === 'CLOSED') return { canStart: false, reason: 'Đã đóng' };
  if (used >= max) return { canStart: false };
  return { canStart: true };
}

interface Props {
  assignments: TeacherAssignment[];
  onStartAssignment: (item: TeacherAssignment) => void;
  onViewResult: (item: TeacherAssignment) => void;
}

export default function AssignmentCard({ assignments, onStartAssignment, onViewResult }: Props) {
  const pendingCount = assignments.filter((a) => !a.isCompleted && availability(a).canStart).length;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <WoodLabel text="Đề kiểm tra giáo viên giao" fontSize={15} />
        {pendingCount > 0 && (
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{pendingCount} đề mới</Text>
          </View>
        )}
      </View>

      <View style={styles.list}>
        {assignments.length === 0 ? (
          <View style={styles.card}>
            <View style={styles.docIconBox}>
              <Ionicons name="people" size={22} color="#64748b" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title}>Chưa có đề thầy cô giao</Text>
              <Text style={styles.meta}>
                Đề thầy cô giao chỉ hiện khi em đã vào lớp: nhập mã lớp thầy cô gửi ở mục Cá nhân → Lớp của em.
              </Text>
            </View>
          </View>
        ) : null}
        {assignments.map((item) => {
          const { canStart, reason } = availability(item);
          const max = item.maxAttempts ?? 1;
          const used = item.attemptsUsed ?? 0;
          const deadline = item.closeAt ? when(item.closeAt) : item.deadline;
          return (
            <View key={item.id} style={styles.card}>
              <View style={styles.docIconBox}>
                <Ionicons
                  name={item.isCompleted ? 'checkmark-done-circle' : 'document-text'}
                  size={24}
                  color={item.isCompleted ? '#16a34a' : '#0284c7'}
                />
              </View>

              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.meta}>
                  {item.questionCount} câu · {item.durationMinutes} phút
                  {deadline ? ` · Hạn ${deadline}` : ''}
                  {max > 1 ? ` · ${used}/${max} lần` : ''}
                </Text>

                {item.isCompleted ? (
                  <View style={styles.completedTag}>
                    <Text style={styles.completedTagText}>
                      {item.scoreHidden ? (
                        'Đã nộp · chờ công bố điểm'
                      ) : (
                        <>
                          Đã làm: <Text style={styles.scoreHighlight}>{item.score}/100 đ</Text>
                        </>
                      )}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.pendingTag}>
                    <Text style={styles.pendingTagText}>{reason ?? 'Chưa làm'}</Text>
                  </View>
                )}
              </View>

              {canStart ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.isCompleted ? 'Làm lại' : 'Bắt đầu làm'} ${item.title}`}
                  onPress={() => onStartAssignment(item)}
                  style={styles.actionBtnGradient}
                >
                  <LinearGradient colors={gameGradients.greenAnswer} style={styles.gradientBtn}>
                    <Text style={styles.btnText}>
                      {item.isCompleted ? `Làm lần ${used + 1} →` : 'Bắt đầu làm bài →'}
                    </Text>
                  </LinearGradient>
                </Pressable>
              ) : item.isCompleted ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onViewResult(item)}
                  style={styles.actionBtnOutline}
                >
                  <Text style={styles.btnOutlineText}>Xem kết quả →</Text>
                </Pressable>
              ) : (
                <View
                  style={[styles.actionBtnOutline, styles.lockedBtn]}
                  accessibilityLabel={reason}
                >
                  <Ionicons name="lock-closed-outline" size={14} color="#64748b" />
                  <Text style={styles.lockedText}>{reason ?? 'Chưa mở'}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lockedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderColor: '#cbd5e1',
  },
  lockedText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 12,
    color: '#64748b',
  },
  container: {
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countBadge: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  countText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 11,
    color: '#ffffff',
  },
  list: {
    gap: 10,
    marginTop: 4,
  },
  card: {
    backgroundColor: '#fffdfa',
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: '#fed7aa',
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    boxShadow: '0px 4px 0px 0px #fb923c',
  },
  docIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#eff6ff',
    borderWidth: 1.5,
    borderColor: '#bfdbfe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 14,
    color: '#1e293b',
  },
  meta: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#64748b',
  },
  completedTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#f0fdf4',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  completedTagText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#15803d',
  },
  scoreHighlight: {
    fontFamily: gameFonts.bodyExtraBold,
    color: '#16a34a',
  },
  pendingTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#fef2f2',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pendingTagText: {
    fontFamily: gameFonts.bodyBold,
    fontSize: 11,
    color: '#dc2626',
  },
  actionBtnOutline: {
    borderWidth: 1.5,
    borderColor: '#1d4ed8',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#eff6ff',
  },
  btnOutlineText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 12,
    color: '#1d4ed8',
  },
  actionBtnGradient: {
    borderRadius: 14,
    boxShadow: '0px 3px 0px 0px #1e8a52',
  },
  gradientBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#bbf7d0',
  },
  btnText: {
    fontFamily: gameFonts.bodyExtraBold,
    fontSize: 12,
    color: '#ffffff',
  },
});
