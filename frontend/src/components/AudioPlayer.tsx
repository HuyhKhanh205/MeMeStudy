import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioClip } from '../hooks/useAudioClip';
import { colors, radius, spacing } from '../theme';

/** Nút nghe thử gọn (màn soạn đề của giáo viên): phát / dừng + thanh tiến độ + thời gian. */
export default function AudioPlayer({ uri, label = 'Nghe thử' }: { uri: string; label?: string }) {
  const clip = useAudioClip(uri);
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={clip.playing ? 'Dừng audio' : label}
        onPress={() => void clip.toggle()}
        style={styles.btn}
        hitSlop={6}
      >
        <Ionicons name={clip.playing ? 'pause' : 'play'} size={18} color="#ffffff" />
      </Pressable>
      <View style={styles.flex}>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(clip.progress * 100)}%` }]} />
        </View>
        <Text style={styles.time}>{clip.isLoaded ? clip.timeLabel : 'Đang tải audio…'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
    gap: 4,
  },
  track: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    backgroundColor: colors.primary,
  },
  time: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
