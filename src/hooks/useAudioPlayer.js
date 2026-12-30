import { useCallback, useEffect, useRef, useState } from "react";
import { generateSpeechBlob } from "../services/api.js";
import { isTtsSupported } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";

export function useAudioPlayer() {
  const audioRef = useRef(null);
  const urlRef = useRef(null);
  const audioLangRef = useRef(null);

  const [audioUrl, setAudioUrl] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState({ message: "", type: "" });

  const reset = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    audioLangRef.current = null;
    setAudioUrl(null);
    setIsPlaying(false);
    setStatus({ message: "", type: "" });
  }, []);

  const pause = useCallback(() => {
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
  }, []);

  useEffect(() => {
    return () => {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
      }
    };
  }, []);

  const playOrToggle = useCallback(async ({ text, langCode, strings = I18N["en-IN"] }) => {
    if (!text || !isTtsSupported(langCode)) return;
    const el = audioRef.current;

    if (el && !el.paused && !el.ended && urlRef.current) {
      el.pause();
      el.currentTime = 0;
      setIsPlaying(false);
      return;
    }

    if (urlRef.current && audioLangRef.current === langCode) {
      setStatus({ message: "", type: "" });
      if (el) {
        await el.play().catch(() => {
          setStatus({
            message: strings.audioReadyInfo || I18N["en-IN"].audioReadyInfo,
            type: "info",
          });
        });
      }
      return;
    }

    setIsGenerating(true);
    setStatus({
      message: strings.generatingAudio || I18N["en-IN"].generatingAudio,
      type: "loading",
    });

    try {
      const blob = await generateSpeechBlob(text, langCode);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const nextUrl = URL.createObjectURL(blob);
      urlRef.current = nextUrl;
      audioLangRef.current = langCode;
      setAudioUrl(nextUrl);
      setStatus({ message: "", type: "" });

      // Wait one microtask/frame for <audio src={nextUrl}> to update
      requestAnimationFrame(() => {
        const player = audioRef.current;
        if (player) {
          player.src = nextUrl;
          player.play().catch(() => {
            setStatus({
              message: strings.audioReadyInfo || I18N["en-IN"].audioReadyInfo,
              type: "info",
            });
          });
        }
      });
    } catch (error) {
      setStatus({
        message: error.message || strings.audioError || I18N["en-IN"].audioError,
        type: "error",
      });
    } finally {
      setIsGenerating(false);
    }
  }, []);

  const onPlay = useCallback(() => setIsPlaying(true), []);
  const onPause = useCallback(() => setIsPlaying(false), []);
  const onEnded = useCallback(() => setIsPlaying(false), []);

  return {
    audioRef,
    audioUrl,
    isPlaying,
    isGenerating,
    status,
    reset,
    pause,
    playOrToggle,
    audioHandlers: { onPlay, onPause, onEnded },
  };
}
