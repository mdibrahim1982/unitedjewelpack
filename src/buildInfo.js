// Identifies the build that is running. Injected by vite.config.js; in dev
// (`npm run dev`) and in the test harness there is no build id.
const env = (typeof import.meta !== "undefined" && import.meta.env) || {};
export const BUILD_ID = env.VITE_BUILD_ID || "dev";
export const BUILD_TIME = env.VITE_BUILD_TIME || null;

// "20 Dec 2026 · a1b2c3d" for the footer
export function buildLabel() {
  if (BUILD_ID === "dev") return "dev";
  const sha = BUILD_ID.split(".")[0];
  const d = BUILD_TIME ? new Date(BUILD_TIME) : null;
  const date = d && !isNaN(d)
    ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";
  return [date, sha !== "local" ? sha : ""].filter(Boolean).join(" · ");
}
