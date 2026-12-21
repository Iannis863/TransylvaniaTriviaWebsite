// A browser has a fresh random identity each week. No device or network attributes.
export function localGames(weekId: string, userId?: string) {
  const prefix = "tt:games:";
  const key = prefix + weekId + ":" + (userId ?? "guest");
  type Saved = { id?: string; receipts: Record<string, string> };
  let saved: Saved = { receipts: {} };
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
      if (value?.receipts && typeof value.receipts === "object") saved = value;
    } catch { /* Private browsing can restrict storage. */ }
  }
  try {
    for (const old of Object.keys(localStorage)) {
      if (old.startsWith(prefix) && !old.startsWith(prefix + weekId + ":")) localStorage.removeItem(old);
    }
  } catch { /* Keep in memory. */ }
  read();
  function persist() {
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* Keep in memory. */ }
  }
  return {
    guestId() {
      if (userId) return undefined;
      if (!saved.id) read();
      if (!saved.id) { saved.id = crypto.randomUUID(); persist(); }
      return saved.id;
    },
    receipts: () => saved.receipts,
    save(game: string, receipt: string) { read(); saved.receipts[game] = receipt; persist(); },
    reset() { saved.receipts = {}; persist(); },
  };
}
