export const MAX_COMPRESSED_BYTES = 2.8 * 1024 * 1024;
export const HARD_LIMIT_BYTES = 3 * 1024 * 1024;
export const MAX_PDF_PAGES = 500;
export const POLL_INTERVAL_MS = 2000;
export const MAX_POLL_ATTEMPTS = 60;
export const TRANSLATE_CHUNK_LIMIT = 480; // Safely under /api/translate's 500-char limit
export const TRANSLATE_MAX_CONCURRENCY = 3;
export const TRANSLATE_MAX_RETRIES = 2;
export const TRANSLATE_RETRY_DELAYS_MS = [300, 800];
export const SPEAK_MAX_LENGTH = 2500;
export const TEXT_MAX_LENGTH = 4000;
export const ASK_MAX_LENGTH = 500;
export const ASK_MAX_RECORD_SECONDS = 25;
export const ASK_MAX_AUDIO_BYTES = 2.5 * 1024 * 1024;

// Exact same localStorage keys as the vanilla app so saved notices and preferences survive.
export const LANG_STORAGE_KEY = "notice_reader_lang";
export const UI_CACHE_STORAGE_KEY = "notice_reader_ui_cache_v9";
export const IOS_HINT_DISMISSED_KEY = "notice_reader_ios_hint_dismissed";
export const LARGE_TEXT_STORAGE_KEY = "notice_reader_large_text";
export const SAVED_NOTICES_STORAGE_KEY = "notice_reader_saved_v1";
export const TITLE_CACHE_STORAGE_KEY = "notice_reader_title_cache_v1";
export const PUSH_ENABLED_STORAGE_KEY = "notice_reader_push_enabled_v1";
