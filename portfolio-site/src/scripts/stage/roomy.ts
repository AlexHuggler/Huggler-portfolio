/**
 * Where the home page's story is told on the spot: room for words above a
 * scene, and motion welcome. BaseLayout asks before the first paint, so the
 * page never changes shape while it loads; director.ts asks again whenever the
 * window changes.
 */
export const ROOMY = "(min-width: 900px) and (min-height: 560px) and (prefers-reduced-motion: no-preference)";
