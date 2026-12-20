// Phones and tablets: where a new tab opened after a delay is blocked and a
// WhatsApp link must be a real tap (or a same-tab navigation) to open the app.
export function isMobileDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  // iPadOS reports itself as a Mac but has a touch screen
  return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
}
