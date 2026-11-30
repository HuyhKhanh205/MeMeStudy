import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useState } from 'react';
import { speechTextOf } from '../utils/media';
import { formatSeconds } from './useCountdown';

/**
 * Phát đoạn nghe của câu hỏi:
 * - file audio thật (URL) → expo-audio, có thanh tiến độ;
 * - lời đọc "tts:<nội dung>" → đọc bằng giọng máy tiếng Anh (expo-speech), không cần file.
 * Đổi `uri` (sang câu khác) thì dừng đoạn cũ. `uri = null` → không có gì để phát.
 */
export function useAudioClip(uri: string | null) {
  const speech = speechTextOf(uri);
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    player.pause();
    if (uri && !speech) player.replace(uri);
    return () => {
      void Speech.stop();
    };
  }, [player, uri, speech]);

  const duration = status.duration > 0 ? status.duration : 0;
  const atEnd = duration > 0 && status.currentTime >= duration - 0.25;

  const toggle = useCallback(async () => {
    if (!uri) return false;
    if (speech) {
      if (speaking) {
        await Speech.stop();
        setSpeaking(false);
        return false;
      }
      Speech.speak(speech, {
        language: 'en-US',
        rate: 0.85, // chậm hơn một chút cho học sinh tiểu học
        onStart: () => setSpeaking(true),
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => setSpeaking(false),
      });
      setSpeaking(true);
      return true;
    }
    if (status.playing) {
      player.pause();
      return false;
    }
    if (atEnd || status.didJustFinish) await player.seekTo(0); // nghe lại từ đầu
    player.play();
    return true;
  }, [atEnd, player, speaking, speech, status.didJustFinish, status.playing, uri]);

  const stop = useCallback(() => {
    if (speech) void Speech.stop();
    else player.pause();
  }, [player, speech]);

  return {
    playing: speech ? speaking : status.playing,
    isLoaded: speech ? true : status.isLoaded,
    /** Lời đọc bằng giọng máy: không có độ dài → thanh tiến độ đầy khi đang đọc. */
    progress: speech
      ? speaking
        ? 1
        : 0
      : duration > 0
        ? Math.min(1, status.currentTime / duration)
        : 0,
    timeLabel: speech
      ? speaking
        ? 'Đang đọc (giọng máy)…'
        : 'Giọng đọc máy'
      : duration > 0
        ? `${formatSeconds(status.currentTime)} / ${formatSeconds(duration)}`
        : formatSeconds(status.currentTime),
    /** Bấm: đang phát → dừng; đang dừng → phát (hết bài thì phát lại từ đầu). Trả true nếu vừa bắt đầu phát. */
    toggle,
    stop,
  };
}
