export const IDENTITY = { name: 'Overlay Studio', toolId: 'GS-TOOL-OVERLAY-STUDIO', release: 'R1' };
export const FPS = 25;
export const RECIPE_SCHEMA = 'GS-Overlay-Studio-1';
export const DEFAULTS = Object.freeze({
  titleText: '5 LIFE LESSONS FROM DAD', titleAccentLastWord: true,
  titleInAnim: 'instant', titleInDur: 0.45, titleSize: 88,
  items: ['KEEP YOUR [WORD]', "CRUELTY ISN'T [STRENGTH]", 'ASK FOR [HELP]', 'OWN YOUR [MISTAKES]', 'MY LOVE IS [UNCONDITIONAL]'],
  itemStagger: 0.55, itemAnimDur: 0.38, holdDuration: 1.8, exitDuration: 0.5,
  groupExitAnim: 'slideDownFade', posY: 920, blockScale: 1,
  previewBgMode: 'checker', exportBgMode: 'transparent'
});
const ranges = { titleInDur:[0.2,1.2], titleSize:[44,132], itemStagger:[0.25,1.5], itemAnimDur:[0.2,0.9], holdDuration:[0.5,5], exitDuration:[0.25,1.2], posY:[450,1250], blockScale:[0.75,1.25] };
const enums = { titleInAnim:['instant','slideUp','wipeRight','popScale','fade'], groupExitAnim:['slideDownFade','slideLeftFade','scaleDownFade','fadeOnly'], previewBgMode:['checker','reference','dark'], exportBgMode:['transparent','greenscreen','bluescreen'] };
export function validateSettings(value) {
  if (!value || typeof value !== 'object') throw Error('Recipe settings are missing.');
  const out = {};
  if (typeof value.titleText !== 'string' || !value.titleText.trim() || value.titleText.length > 100) throw Error('Use a title of 1–100 characters.');
  out.titleText = value.titleText;
  if (typeof value.titleAccentLastWord !== 'boolean') throw Error('Invalid title highlight setting.');
  out.titleAccentLastWord = value.titleAccentLastWord;
  if (!Array.isArray(value.items) || value.items.length !== 5 || value.items.some(v => typeof v !== 'string' || !v.trim() || v.length > 120)) throw Error('A recipe needs five lessons of 1–120 characters each.');
  out.items = [...value.items];
  for (const [key,[min,max]] of Object.entries(ranges)) {
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < min || value[key] > max) throw Error(`Invalid ${key}.`);
    out[key] = value[key];
  }
  for (const [key,choices] of Object.entries(enums)) {
    if (!choices.includes(value[key])) throw Error(`Invalid ${key}.`);
    out[key] = value[key];
  }
  return out;
}
export const freshSettings = () => validateSettings(DEFAULTS);
export function getTimelineMetrics(state) {
  const titleStart = 0;
  const titleEnd = state.titleInAnim === 'instant' ? 0 : state.titleInDur;
  const listStart = Math.max(0.15, titleEnd * 0.72);
  const listCompleteTime = listStart + (state.items.length-1)*state.itemStagger + state.itemAnimDur;
  const exitStartTime = listCompleteTime + state.holdDuration;
  const animationEnd = exitStartTime + state.exitDuration;
  // Three complete clear frames allow asynchronous native capture to settle.
  const frameCount = Math.ceil(animationEnd * FPS) + 3;
  return {titleStart,titleEnd,listStart,listCompleteTime,exitStartTime,animationEnd,frameCount,totalDuration:frameCount/FPS};
}
export function toRecipe(settings) {
  return {schema:RECIPE_SCHEMA,tool:IDENTITY,frame:{width:1080,height:1920,fps:FPS},settings:validateSettings(settings)};
}
export function fromRecipe(recipe) {
  if (recipe?.schema !== RECIPE_SCHEMA || recipe.frame?.width !== 1080 || recipe.frame?.height !== 1920 || recipe.frame?.fps !== FPS) throw Error('Open an Overlay Studio R1 recipe (1080×1920, 25 fps).');
  return validateSettings(recipe.settings);
}
export const clamp01 = v => Math.max(0,Math.min(1,v));
export const easeOutCubic = t => 1-(1-t)**3;
export const easeInCubic = t => t**3;
export const easeOutBack = t => 1+2.45*(t-1)**3+1.45*(t-1)**2;
export function parseLineSegments(raw) {
  const text = raw.toUpperCase(), match = text.match(/^(.*?)\[(.*?)\](.*)$/);
  return match ? [{text:match[1],highlight:false},{text:match[2],highlight:true},{text:match[3],highlight:false}].filter(s=>s.text) : [{text,highlight:false}];
}
