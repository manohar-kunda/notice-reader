import { useCallback, useEffect, useState } from "react";
import { loadLargeTextPreference, saveLargeTextPreference } from "../utils/storage.js";

export function useLargeText() {
  const [largeText, setLargeText] = useState(() => loadLargeTextPreference());

  useEffect(() => {
    document.documentElement.classList.toggle("large-text", largeText);
    saveLargeTextPreference(largeText);
  }, [largeText]);

  const toggleLargeText = useCallback(() => {
    setLargeText((prev) => !prev);
  }, []);

  return { largeText, toggleLargeText };
}
