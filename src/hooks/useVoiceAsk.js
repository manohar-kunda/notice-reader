import { useCallback, useEffect, useRef, useState } from "react";
import { I18N } from "../i18n/strings.js";
import { askNoticeQuestion, transcribeQuestion, translateString } from "../services/api.js";
import { pickSupportedAudioMimeType } from "../utils/audio.js";
import {
  ASK_MAX_AUDIO_BYTES,
  ASK_MAX_LENGTH,
  ASK_MAX_RECORD_SECONDS,
  SPEAK_MAX_LENGTH,
} from "../utils/constants.js";
import { blobToBase64 } from "../utils/file.js";
import { useAudioPlayer } from "./useAudioPlayer.js";

export function useVoiceAsk({ currentLang, strings, sessionNoticeText, onBeforeRecord }) {
  const [questionInput, setQuestionInput] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [status, setStatus] = useState({ message: "", type: "" });
  const [lastQuestion, setLastQuestion] = useState("");
  const [answerEn, setAnswerEn] = useState("");
  const [notMentioned, setNotMentioned] = useState(false);
  const [displayAnswer, setDisplayAnswer] = useState("");

  const answerCacheRef = useRef({});
  const translateReqIdRef = useRef(0);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const chunksRef = useRef([]);
  const recordStartedAtRef = useRef(0);
  const timerIdRef = useRef(null);
  const autoStopIdRef = useRef(null);

  const player = useAudioPlayer();

  const cleanupRecording = useCallback(() => {
    if (timerIdRef.current) {
      clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (autoStopIdRef.current) {
      clearTimeout(autoStopIdRef.current);
      autoStopIdRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    setIsRecording(false);
    setElapsedSeconds(0);
  }, []);

  const cancelRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop errors during cancel
      }
    }
    cleanupRecording();
  }, [cleanupRecording]);

  const resetAsk = useCallback(() => {
    cancelRecording();
    player.reset();
    translateReqIdRef.current += 1;
    setIsBusy(false);
    setQuestionInput("");
    setStatus({ message: "", type: "" });
    setLastQuestion("");
    setAnswerEn("");
    setNotMentioned(false);
    setDisplayAnswer("");
    answerCacheRef.current = {};
  }, [cancelRecording, player]);

  useEffect(() => {
    window.addEventListener("pagehide", cancelRecording);
    return () => {
      window.removeEventListener("pagehide", cancelRecording);
      cancelRecording();
    };
  }, [cancelRecording]);

  const renderAnswerInLanguage = useCallback(
    async (baseAnswerEn, isNotMentionedFlag, langCode, uiStrings) => {
      if (!baseAnswerEn) return;
      const reqId = ++translateReqIdRef.current;
      const fallback = I18N["en-IN"];
      player.reset();

      if (isNotMentionedFlag) {
        setDisplayAnswer(uiStrings.askNotMentioned || fallback.askNotMentioned);
        return;
      }

      if (langCode === "en-IN") {
        setDisplayAnswer(baseAnswerEn);
        return;
      }

      if (answerCacheRef.current[langCode]) {
        setDisplayAnswer(answerCacheRef.current[langCode]);
        return;
      }

      setDisplayAnswer(baseAnswerEn);
      try {
        const translated = await translateString(baseAnswerEn, langCode, "en-IN");
        if (reqId !== translateReqIdRef.current) return;
        if (translated && translated.trim()) {
          answerCacheRef.current[langCode] = translated.trim();
          setDisplayAnswer(translated.trim());
        }
      } catch {
        // Keep English answer on translation failure
      }
    },
    [player]
  );

  // Re-translate displayed answer when the user switches languages
  useEffect(() => {
    if (answerEn) {
      renderAnswerInLanguage(answerEn, notMentioned, currentLang, strings);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLang]);

  // Keep localized "not mentioned" message in sync if UI strings finish translating
  useEffect(() => {
    if (notMentioned && answerEn) {
      setDisplayAnswer(strings.askNotMentioned || I18N["en-IN"].askNotMentioned);
    }
  }, [notMentioned, answerEn, strings.askNotMentioned]);

  const submitQuestion = useCallback(
    async (rawQuestion) => {
      const fallback = I18N["en-IN"];
      const trimmed = String(rawQuestion || "").trim();

      if (!trimmed) {
        setStatus({
          message: strings.askEmptyQuestion || fallback.askEmptyQuestion,
          type: "error",
        });
        return;
      }
      if (trimmed.length > ASK_MAX_LENGTH) {
        setStatus({
          message: `Question must be ${ASK_MAX_LENGTH} characters or fewer.`,
          type: "error",
        });
        return;
      }
      if (!sessionNoticeText) {
        setStatus({
          message: strings.askNoNoticeText || fallback.askNoNoticeText,
          type: "error",
        });
        return;
      }

      player.reset();
      setIsBusy(true);
      setStatus({
        message: strings.askThinking || fallback.askThinking,
        type: "loading",
      });

      try {
        const data = await askNoticeQuestion({
          question: trimmed,
          noticeText: sessionNoticeText,
          languageCode: currentLang,
        });
        if (!data?.answer) {
          throw new Error(strings.askAnswerFailed || fallback.askAnswerFailed);
        }

        const cleanAnswer = String(data.answer).trim();
        const isNotMentionedFlag = Boolean(data.not_mentioned);
        setLastQuestion(trimmed);
        setAnswerEn(cleanAnswer);
        setNotMentioned(isNotMentionedFlag);
        answerCacheRef.current = { "en-IN": cleanAnswer };

        await renderAnswerInLanguage(cleanAnswer, isNotMentionedFlag, currentLang, strings);
        setStatus({ message: "", type: "" });
      } catch (error) {
        setStatus({
          message: error.message || strings.askAnswerFailed || fallback.askAnswerFailed,
          type: "error",
        });
      } finally {
        setIsBusy(false);
      }
    },
    [currentLang, player, renderAnswerInLanguage, sessionNoticeText, strings]
  );

  const handleRecordedBlob = useCallback(
    async (blob, mimeType, durationSeconds) => {
      const fallback = I18N["en-IN"];
      if (!blob || blob.size === 0) {
        setStatus({
          message: strings.askRecordFailed || fallback.askRecordFailed,
          type: "error",
        });
        return;
      }
      if (blob.size > ASK_MAX_AUDIO_BYTES) {
        setStatus({
          message: "Audio recording is too large. Please keep it under 25 seconds.",
          type: "error",
        });
        return;
      }

      setIsBusy(true);
      setStatus({
        message: strings.askTranscribing || fallback.askTranscribing,
        type: "loading",
      });

      try {
        const audioBase64 = await blobToBase64(blob);
        const data = await transcribeQuestion({
          audioBase64,
          mimeType: (mimeType || blob.type || "audio/webm").split(";")[0].trim(),
          languageCode: currentLang,
          durationSeconds: Math.min(ASK_MAX_RECORD_SECONDS, Math.max(0.1, durationSeconds)),
        });

        const transcript = typeof data?.transcript === "string" ? data.transcript.trim() : "";
        if (!transcript) {
          throw new Error(strings.askTranscribeFailed || fallback.askTranscribeFailed);
        }

        setQuestionInput(transcript);
        await submitQuestion(transcript);
      } catch (error) {
        setStatus({
          message: error.message || strings.askTranscribeFailed || fallback.askTranscribeFailed,
          type: "error",
        });
        setIsBusy(false);
      }
    },
    [currentLang, strings, submitQuestion]
  );

  const toggleRecording = useCallback(async () => {
    const fallback = I18N["en-IN"];
    if (isBusy) return;

    if (isRecording && mediaRecorderRef.current) {
      if (mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setStatus({
        message: strings.askMicUnsupported || fallback.askMicUnsupported,
        type: "error",
      });
      return;
    }

    if (!sessionNoticeText) {
      setStatus({
        message: strings.askNoNoticeText || fallback.askNoNoticeText,
        type: "error",
      });
      return;
    }

    player.reset();
    if (onBeforeRecord) onBeforeRecord();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const preferredMime = pickSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const actualMime = recorder.mimeType || preferredMime || "audio/webm";
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();
      setIsRecording(true);
      setElapsedSeconds(0);
      setStatus({
        message: strings.askRecording || fallback.askRecording,
        type: "loading",
      });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cleanupRecording();
        setStatus({
          message: strings.askRecordFailed || fallback.askRecordFailed,
          type: "error",
        });
      };

      recorder.onstop = () => {
        const durationSeconds = (Date.now() - recordStartedAtRef.current) / 1000;
        const chunks = [...chunksRef.current];
        cleanupRecording();
        const blob = new Blob(chunks, { type: actualMime });
        handleRecordedBlob(blob, actualMime, durationSeconds);
      };

      recorder.start(250);

      timerIdRef.current = setInterval(() => {
        setElapsedSeconds((Date.now() - recordStartedAtRef.current) / 1000);
      }, 250);

      autoStopIdRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      }, ASK_MAX_RECORD_SECONDS * 1000);
    } catch (error) {
      cleanupRecording();
      const isDenied =
        error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError";
      setStatus({
        message: isDenied
          ? strings.askMicDenied || fallback.askMicDenied
          : strings.askRecordFailed || fallback.askRecordFailed,
        type: "error",
      });
    }
  }, [cleanupRecording, handleRecordedBlob, isBusy, isRecording, onBeforeRecord, player, sessionNoticeText, strings]);

  const stopIfRecordingOrSubmit = useCallback(() => {
    if (isRecording && mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      return;
    }
    if (isBusy) return;
    submitQuestion(questionInput);
  }, [isBusy, isRecording, questionInput, submitQuestion]);

  const playAnswer = useCallback(() => {
    if (!displayAnswer || isBusy) return;
    const text =
      displayAnswer.length > SPEAK_MAX_LENGTH
        ? displayAnswer.slice(0, SPEAK_MAX_LENGTH - 1).trim()
        : displayAnswer;
    player.playOrToggle({ text, langCode: currentLang, strings });
  }, [currentLang, displayAnswer, isBusy, player, strings]);

  const effectiveStatus = player.status.message ? player.status : status;

  return {
    questionInput,
    setQuestionInput,
    isRecording,
    elapsedSeconds,
    isBusy,
    status: effectiveStatus,
    lastQuestion,
    displayAnswer,
    player,
    toggleRecording,
    stopIfRecordingOrSubmit,
    playAnswer,
    resetAsk,
  };
}
