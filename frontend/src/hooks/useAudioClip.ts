import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useEffect } from 'react';
import { formatSeconds } from './useCountdown';

/**
 * Phát một đoạn audio (expo-audio): dùng cho câu NGHE ở màn Làm bài và nút nghe thử khi soạn đề.
 * Đổi `uri` (sang câu khác) thì dừng đoạn cũ và nạp đoạn mới. `uri = null` → không có gì để phát.
 */
export function useAudioClip(uri: string | null) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    player.pause();
    if (uri) player.replace(uri);
  }, [player, uri]);

  const duration = status.duration > 0 ? status.duration : 0;
  const atEnd = duration > 0 && status.currentTime >= duration - 0.25;

  const toggle = useCallback(async () => {
    if (!uri) return false;
    if (status.playing) {
      player.pause();
      return false;
    }
    if (atEnd || status.didJustFinish) await player.seekTo(0); // nghe lại từ đầu
    player.play();
    return true;
  }, [atEnd, player, status.didJustFinish, status.playing, uri]);

  const stop = useCallback(() => player.pause(), [player]);

  return {
    playing: status.playing,
    isLoaded: status.isLoaded,
    progress: duration > 0 ? Math.min(1, status.currentTime / duration) : 0,
    /** "00:12 / 00:45" (chưa biết độ dài thì chỉ hiện thời điểm hiện tại) */
    timeLabel:
      duration > 0
        ? `${formatSeconds(status.currentTime)} / ${formatSeconds(duration)}`
        : formatSeconds(status.currentTime),
    /** Bấm: đang phát → dừng; đang dừng → phát (hết bài thì phát lại từ đầu). Trả true nếu vừa bắt đầu phát. */
    toggle,
    stop,
  };
}
