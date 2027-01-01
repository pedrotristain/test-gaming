import { ACTION_SYMBOLS, CORNER_ASSETS, RESOURCES } from './cave-crawl-data.js';

export function validComponents(components) {
  if (!components || typeof components !== 'object' || Array.isArray(components)) return false;
  const entries = Object.entries(components);
  return entries.every(([id, t]) => {
    if (!(/^(background|border|corner\d+|symbol\d+|text\d+|title|body)$/.test(id) && t && typeof t === 'object' &&
    ['x', 'y', 'scale', 'rotation'].every((key) => Number.isFinite(t[key])) &&
    Math.abs(t.x) <= 10000 && Math.abs(t.y) <= 10000 &&
    t.scale >= 0.05 && t.scale <= 10 && Math.abs(t.rotation) <= 1000 &&
    (t.color === undefined || /^#[0-9a-f]{6}$/i.test(t.color)) &&
    (t.hidden === undefined || typeof t.hidden === 'boolean') &&
    (t.cornerColorOverride === undefined || (/^corner[01]$/.test(id) && typeof t.cornerColorOverride === 'boolean' &&
      (!t.cornerColorOverride || t.color !== undefined))) &&
    (t.reverseResourceColors === undefined || (id === 'corner0' && typeof t.reverseResourceColors === 'boolean')) &&
    (t.roundness === undefined || (id === 'border' && Number.isInteger(t.roundness) && t.roundness >= 0 && t.roundness <= 47)) &&
    (t.fontSize === undefined || (t.kind === 'text' && Number.isFinite(t.fontSize) && t.fontSize >= 1 && t.fontSize <= 100)) &&
    (t.isTitle === undefined || (t.kind === 'text' && typeof t.isTitle === 'boolean')) &&
    (t.source === undefined || (t.source === 'action' && t.kind === 'image')) &&
    (t.file === undefined || (id === 'background' && t.kind === 'background' &&
      /^cards\/(?:custom\/[a-z0-9-]+\.(?:png|jpg|webp)|backgrounds\/(?:red|yellow|green|purple|blue|door|challenge)\.png)$/.test(t.file))) &&
    (t.kind === undefined ||
      (t.kind === 'background' && id === 'background' && typeof t.file === 'string') ||
      ((t.kind === 'image' || t.kind === 'circle') && /^symbol\d+$/.test(id) &&
        (t.source === 'action' ? ACTION_SYMBOLS.includes(t.code) : Object.hasOwn(RESOURCES, t.code))) ||
      (t.kind === 'text' && /^(text\d+|title|body)$/.test(id) && typeof t.text === 'string' && t.text.trim().length > 0 &&
        t.text.length <= 1000 && typeof t.bold === 'boolean' &&
        Number.isFinite(t.width) && t.width >= 10 && t.width <= 200 &&
        Number.isFinite(t.height) && t.height >= 10 && t.height <= 200) ||
      (t.kind === 'corner' && /^corner[01]$/.test(id) && CORNER_ASSETS.includes(t.code))))) return false;
    if (t.kind === undefined && /^(text\d+|background)$/.test(id)) return false;
    if (t.mate === undefined && t.mirrored === undefined) return true;
    if (!['image', 'circle'].includes(t.kind) || typeof t.mate !== 'string' || t.mate === id ||
        typeof t.mirrored !== 'boolean' || !Object.hasOwn(components, t.mate)) return false;
    const mate = components[t.mate];
    return !!mate && mate.mate === id && mate.kind === t.kind && mate.code === t.code && mate.source === t.source &&
      typeof mate.mirrored === 'boolean' && mate.mirrored !== t.mirrored &&
      mate.x === -t.x && mate.y === -t.y && mate.scale === t.scale &&
      mate.rotation === t.rotation && mate.color === t.color && !!mate.hidden === !!t.hidden;
  });
}

export function parseLayoutHistory(json) {
  const data = JSON.parse(json);
  if (!data || data.version !== 1 || !data.cards || typeof data.cards !== 'object' || Array.isArray(data.cards)) {
    throw new Error('Invalid card layout configuration.');
  }
  if (data.textSizes !== undefined && (!data.textSizes || typeof data.textSizes !== 'object' ||
      Array.isArray(data.textSizes) || !['title', 'description'].every((key) =>
        Number.isFinite(data.textSizes[key]) && data.textSizes[key] >= 1 && data.textSizes[key] <= 100))) {
    throw new Error('Invalid global text sizes.');
  }
  for (const revisions of Object.values(data.cards)) {
    if (!Array.isArray(revisions) || revisions.some((r) =>
      !r || typeof r.savedAt !== 'string' || !validComponents(r.components))) {
      throw new Error('Invalid card layout revision.');
    }
  }
  return data;
}

export function latestLayouts(history) {
  return Object.fromEntries(Object.entries(history.cards)
    .filter(([, revisions]) => revisions.length)
    .map(([key, revisions]) => [key, revisions[revisions.length - 1].components]));
}

export function resourceCornerPalette(components, layout, requiredCodes) {
  const resources = components.filter((component) =>
    (component.kind === 'circle' || (component.kind === 'image' && component.source !== 'action')) &&
    Object.hasOwn(RESOURCES, component.code) && !layout[component.id]?.mirrored);
  const codes = [...new Set(requiredCodes || resources.map((component) => component.code))];
  if (codes.length !== 2) return null;
  const palette = codes.map((code) => {
    const component = resources.find((item) => item.code === code);
    return { code, color: (component && layout[component.id]?.color) || RESOURCES[code].color };
  });
  return palette[0].color.toLowerCase() === palette[1].color.toLowerCase()
    ? palette.map(({ code }) => ({ code, color: RESOURCES[code].color })) : palette;
}
