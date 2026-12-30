async function parseJsonSafely(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function fetchPushConfig() {
  const response = await fetch("/api/push/config", { method: "GET" });
  const data = await parseJsonSafely(response);
  if (!response.ok || !data?.publicKey) {
    throw new Error(data?.error || "Deadline reminders are not configured yet.");
  }
  return data;
}

export async function subscribePush({ subscription, dates, message, languageCode }) {
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription,
      dates,
      message,
      language_code: languageCode,
    }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Could not turn on deadline reminders.");
  }
  return data;
}

export async function syncPushDates({ endpoint, dates, message, languageCode }) {
  const response = await fetch("/api/push/sync-dates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint,
      dates,
      message,
      language_code: languageCode,
    }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    const err = new Error(data?.error || "Could not sync reminder dates.");
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function unsubscribePush(endpoint) {
  const response = await fetch("/api/push/unsubscribe", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Could not delete reminder data.");
  }
  return data;
}
