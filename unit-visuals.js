const portraitHost = 'https://game-assets.swgoh.gg';
const slotNames = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];

export function portraitUrl(thumbnail) {
  return typeof thumbnail === 'string' && /^tex\.charui_[a-z0-9_-]+$/i.test(thumbnail)
    ? `${portraitHost}/textures/${thumbnail.toLowerCase()}.png` : null;
}

export function characterPortrait({ name, thumbnail } = {}) {
  const frame = document.createElement('span');
  frame.className = 'unit-portrait';
  frame.setAttribute('aria-hidden', 'true');
  frame.dataset.initials = (name ?? '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const source = portraitUrl(thumbnail);
  if (source) {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove(), { once: true });
    image.src = source;
    frame.append(image);
  }
  return frame;
}

export function modSlotBadge(slot) {
  const label = document.createElement('span');
  label.className = 'mod-slot';
  const shape = document.createElement('span');
  shape.className = `mod-slot-shape mod-slot-${slot}`;
  shape.setAttribute('aria-hidden', 'true');
  label.append(shape, slotNames[slot - 2] ?? `Slot ${slot}`);
  return label;
}
