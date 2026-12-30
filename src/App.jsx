import { useCallback, useState } from "react";
import { ActionCard } from "./components/ActionCard.jsx";
import { FileUploadPanel } from "./components/FileUploadPanel.jsx";
import { Header } from "./components/Header.jsx";
import { SavedNoticesPanel } from "./components/SavedNoticesPanel.jsx";
import { TabBar } from "./components/TabBar.jsx";
import { TextPastePanel } from "./components/TextPastePanel.jsx";
import { useActionCard } from "./hooks/useActionCard.js";
import { useAudioPlayer } from "./hooks/useAudioPlayer.js";
import { useLanguage } from "./hooks/useLanguage.js";
import { useLargeText } from "./hooks/useLargeText.js";
import { usePwaInstall } from "./hooks/usePwaInstall.js";
import { usePushReminders } from "./hooks/usePushReminders.js";
import { useReplyLetter } from "./hooks/useReplyLetter.js";
import { useSavedNotices } from "./hooks/useSavedNotices.js";
import { useVoiceAsk } from "./hooks/useVoiceAsk.js";

export default function App() {
  const [activeTab, setActiveTab] = useState("photo");

  const { largeText, toggleLargeText } = useLargeText();
  const { canInstall, showIosHint, promptInstall, dismissIosInstallHint } = usePwaInstall();

  const {
    currentLang,
    strings,
    changeLanguage,
    ensureUiStrings,
    getUiStrings,
    hasCachedUiStrings,
    invalidateUiCache,
  } = useLanguage();

  const cardAudio = useAudioPlayer();
  const saved = useSavedNotices(currentLang, strings);
  const reminders = usePushReminders({
    activeNotices: saved.activeNotices,
    currentLang,
    strings,
  });
  const actionCard = useActionCard({
    ensureUiStrings,
    getUiStrings,
    hasCachedUiStrings,
    invalidateUiCache,
  });

  const voiceAsk = useVoiceAsk({
    currentLang,
    strings,
    sessionNoticeText: actionCard.sessionNoticeText,
    onBeforeRecord: cardAudio.pause,
  });

  const replyLetter = useReplyLetter({
    currentLang,
    strings,
    sourceCard: actionCard.sourceCard,
  });

  const handleSelectLanguage = useCallback(
    (langCode) => {
      changeLanguage(langCode);
      cardAudio.reset();
      if (actionCard.sourceCard) {
        actionCard.retranslateForLanguage(langCode);
      }
    },
    [actionCard, cardAudio, changeLanguage]
  );

  const handleExtracted = useCallback(
    async (card, targetLang, docSourceLang = "auto", rawNoticeText = "") => {
      cardAudio.reset();
      voiceAsk.resetAsk();
      replyLetter.resetReply();
      saved.clearSaveStatus();
      await actionCard.loadNewCard(card, targetLang, docSourceLang, rawNoticeText);
    },
    [actionCard, cardAudio, replyLetter, saved, voiceAsk]
  );

  const handleOpenSaved = useCallback(
    async (item) => {
      cardAudio.reset();
      voiceAsk.resetAsk();
      replyLetter.resetReply();
      saved.clearSaveStatus();
      await actionCard.loadSavedCard(item, currentLang);
    },
    [actionCard, cardAudio, currentLang, replyLetter, saved, voiceAsk]
  );

  const parsedDate = actionCard.getActiveResolvedDeadlineDate();
  const isSaved = saved.isCardSaved(actionCard.sourceCard, parsedDate);

  return (
    <main>
      <Header
        strings={strings}
        largeText={largeText}
        onToggleLargeText={toggleLargeText}
        canInstall={canInstall}
        onInstall={promptInstall}
        showIosHint={showIosHint}
        onDismissIosHint={dismissIosInstallHint}
      />

      <TabBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        activeSavedCount={saved.activeNotices.length}
        strings={strings}
      />

      <FileUploadPanel
        hidden={activeTab !== "photo"}
        currentLang={currentLang}
        strings={strings}
        onSelectLanguage={handleSelectLanguage}
        onExtracted={handleExtracted}
      />

      <TextPastePanel
        hidden={activeTab !== "text"}
        currentLang={currentLang}
        strings={strings}
        onSelectLanguage={handleSelectLanguage}
        onExtracted={handleExtracted}
      />

      <SavedNoticesPanel
        hidden={activeTab !== "saved"}
        currentLang={currentLang}
        strings={strings}
        saved={saved}
        reminders={reminders}
        onOpenNotice={handleOpenSaved}
      />

      <ActionCard
        displayedCard={actionCard.displayedCard}
        currentLang={currentLang}
        strings={strings}
        isTranslating={actionCard.isTranslating}
        translateStatus={actionCard.translateStatus}
        showRetryTranslate={actionCard.showRetryTranslate}
        scrollTick={actionCard.scrollTick}
        parsedDate={parsedDate}
        isSaved={isSaved}
        saveStatus={saved.saveStatus}
        onSelectLanguage={handleSelectLanguage}
        onRetryTranslation={() => {
          cardAudio.reset();
          actionCard.retryTranslation(currentLang);
        }}
        onSaveNotice={() =>
          saved.saveNotice(actionCard.sourceCard, actionCard.sourceCardLang, parsedDate)
        }
        cardAudio={cardAudio}
        voiceAsk={voiceAsk}
        replyLetter={replyLetter}
      />
    </main>
  );
}
