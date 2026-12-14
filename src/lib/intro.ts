/** Shorter than this after the page load began, the intro reads as a flicker rather than an intro. */
export const INTRO_MIN_MS = 700;
/** How long the intro takes to thin away (globals.css, .veil.intro). */
export const INTRO_FADE_MS = 1100;
/** If the app hasn't started by now it isn't going to: the page shows without it. */
const HYDRATE_MS = 15000;

/**
 * Runs in <head>, before the first paint.
 *
 * It marks the page `data-js` for as long as JavaScript can be trusted to run it: what waits on a script (the words of
 * the stage) is hidden only under that mark. And on the home page it puts up the intro, which covers everything until
 * the 3D world has drawn its first frame (IntroScreen lifts it); the other pages have nothing to wait for.
 *
 * If one of the app's files fails to load, or it hasn't started within HYDRATE_MS, both come off and the page shows as
 * a plain document (world.css). The app confirms it started by setting `data-hydrated`.
 */
export const BOOT_SCRIPT = `(function(){var d=document.documentElement.dataset;d.js="";d.intro=location.pathname==="/"?"show":"skip";function plain(){if(!("hydrated" in d)){delete d.js;d.intro="done"}}addEventListener("error",function(e){if(e.target&&e.target.tagName==="SCRIPT")plain()},true);setTimeout(plain,${HYDRATE_MS})})()`;
