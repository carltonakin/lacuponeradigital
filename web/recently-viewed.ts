const limit = 8;
const productIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function historyKey(userId?: string) {
  return `ld:recently-viewed:${userId ? 'user:'+userId : 'guest'}`;
}

export function readRecentlyViewed(userId?: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(historyKey(userId)) || '[]');
    if (!Array.isArray(saved)) return [];
    const ids = saved.filter((id): id is string => typeof id === 'string' && productIdPattern.test(id));
    return [...new Set(ids.map(id => id.toLowerCase()))].slice(0, limit);
  } catch {
    return [];
  }
}

export function recordProductView(productId: string, userId?: string) {
  if (!productIdPattern.test(productId)) return;
  const id = productId.toLowerCase();
  const previous = readRecentlyViewed(userId);
  if (previous[0] === id) return;
  const ids = [id,...previous.filter(entry => entry !== id)].slice(0, limit);
  try {
    localStorage.setItem(historyKey(userId), JSON.stringify(ids));
  } catch {
    // Product browsing still works when browser storage is unavailable.
  }
}

export function clearRecentlyViewed(userId?: string) {
  try {
    localStorage.removeItem(historyKey(userId));
  } catch {
    // The page can still dismiss the list in the current session.
  }
}
