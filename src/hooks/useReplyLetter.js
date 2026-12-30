import { useCallback, useState } from "react";
import { I18N } from "../i18n/strings.js";
import { generateReplyLetter } from "../services/api.js";

const EMPTY_DETAILS = {
  full_name: "",
  reference_number: "",
  phone: "",
  requested_date: "",
  correct_amount: "",
  reason_or_note: "",
};

export function useReplyLetter({ currentLang, strings, sourceCard }) {
  const [isOpen, setIsOpen] = useState(false);
  const [requestType, setRequestType] = useState("more_time");
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState({ message: "", type: "" });
  const [letterEn, setLetterEn] = useState("");
  const [letterLocal, setLetterLocal] = useState("");
  const [showLocalBox, setShowLocalBox] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [copiedWhich, setCopiedWhich] = useState(null);

  const updateDetail = useCallback((field, value) => {
    setDetails((prev) => ({ ...prev, [field]: value }));
  }, []);

  const resetReply = useCallback(() => {
    setIsOpen(false);
    setRequestType("more_time");
    setDetails(EMPTY_DETAILS);
    setIsGenerating(false);
    setStatus({ message: "", type: "" });
    setLetterEn("");
    setLetterLocal("");
    setShowLocalBox(false);
    setHasDraft(false);
    setCopiedWhich(null);
  }, []);

  const generate = useCallback(async () => {
    if (!sourceCard || isGenerating) return;
    const fallback = I18N["en-IN"];

    const userDetails = {
      full_name: details.full_name.trim(),
      reference_number: details.reference_number.trim(),
      phone: details.phone.trim(),
      requested_date: requestType === "more_time" ? details.requested_date.trim() : "",
      correct_amount: requestType === "wrong_amount" ? details.correct_amount.trim() : "",
      reason_or_note: details.reason_or_note.trim(),
    };

    setIsGenerating(true);
    setStatus({
      message: strings.replyGenerating || fallback.replyGenerating,
      type: "loading",
    });

    try {
      const data = await generateReplyLetter({
        requestType,
        languageCode: currentLang,
        card: sourceCard,
        userDetails,
      });

      if (!data?.letter_en) {
        throw new Error(strings.replyGenerateFailed || fallback.replyGenerateFailed);
      }

      setHasDraft(true);
      setLetterEn(String(data.letter_en).trim());

      const shouldShowLocal = currentLang !== "en-IN" && !data.translation_failed;
      if (shouldShowLocal && data.letter_localized) {
        setLetterLocal(String(data.letter_localized).trim());
        setShowLocalBox(true);
      } else {
        setLetterLocal("");
        setShowLocalBox(false);
      }

      if (data.translation_failed) {
        setStatus({
          message: strings.replyTranslateFailed || fallback.replyTranslateFailed,
          type: "error",
        });
      } else {
        setStatus({ message: "", type: "" });
      }
    } catch (error) {
      setStatus({
        message: error.message || strings.replyGenerateFailed || fallback.replyGenerateFailed,
        type: "error",
      });
    } finally {
      setIsGenerating(false);
    }
  }, [currentLang, details, isGenerating, requestType, sourceCard, strings]);

  const copyText = useCallback(
    async (which, text, textareaEl) => {
      if (!text) return;
      const fallback = I18N["en-IN"];
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(text);
        } else if (textareaEl) {
          textareaEl.focus();
          textareaEl.select();
          document.execCommand("copy");
        }
        setCopiedWhich(which);
        setTimeout(() => {
          setCopiedWhich((prev) => (prev === which ? null : prev));
        }, 1600);
      } catch {
        setStatus({
          message: strings.replyCopyFailed || fallback.replyCopyFailed,
          type: "error",
        });
      }
    },
    [strings]
  );

  return {
    isOpen,
    setIsOpen,
    requestType,
    setRequestType,
    details,
    updateDetail,
    isGenerating,
    status,
    letterEn,
    setLetterEn,
    letterLocal,
    setLetterLocal,
    showLocalBox,
    hasDraft,
    copiedWhich,
    generate,
    copyText,
    resetReply,
  };
}
