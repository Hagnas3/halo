/** Line drawings on a 24 by 24 grid. "f:" fills instead of drawing the line. */
const P = {
  cleave: ['M4 19C7 9 13 4 21 4c-3 7-9 12-17 15Z', 'M9 15 18 7'],
  quickshot: ['M4 20 19 5', 'M12 5h7v7', 'M4 15v5h5'],
  emberbolt: ['M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-5 1 2 2 2 2 2 1-3 0-5 1-8Z'],
  soulbolt: [
    'M12 4a7 7 0 0 0-7 7c0 3 2 4 2 6h10c0-2 2-3 2-6a7 7 0 0 0-7-7Z',
    'M10 20v-3M14 20v-3',
    'f:M9.5 12.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM14.5 12.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z',
  ],
  faultline: ['M3 13l4-3 3 4 3-7 3 9 2-4h3', 'M7 18h10'],
  bullrush: ['M4 5h9v8c0 4-4 6-4.5 6S4 17 4 13Z', 'M16 8h5M16 12h4M16 16h5'],
  roar: ['M4 9v6l5 4V5Z', 'M13 9c1 2 1 4 0 6M16.5 6.5c2 4 2 7 0 11M20 4c3 5 3 11 0 16'],
  magmaheart: ['M12 20C6 16 3 12 4 8c1-3 6-4 8 0 2-4 7-3 8 0 1 4-2 8-8 12Z', 'M12 8l-2 4h4l-2 4'],
  titanfall: ['M7 3h10v7H7Z', 'M12 10v5', 'M3 20l4-3 2 3 3-4 3 4 2-3 4 3'],
  splitwind: ['M12 20V4M9 7l3-3 3 3', 'M12 20 5 8M5 12V8h4', 'M12 20 19 8M19 12V8h-4'],
  rimesnare: ['M12 3v18M4 7.5l16 9M20 7.5l-16 9', 'M9.5 5 12 7.5 14.5 5M9.5 19l2.5-2.5 2.5 2.5'],
  stormpin: ['M13 2 7 12h5l-2 9 8-12h-5l3-7Z'],
  shadowstep: ['M8 5a3 3 0 1 0 0 .1M4 20c0-6 1-9 4-9', 'M16 5a3 3 0 1 0 0 .1M12 20c0-6 1-9 4-9s4 3 4 9'],
  starfall: ['M5 3l3 8M11 3l3 8M17 3l3 8', 'M4 17l2 3M10 15l2 5M17 16l1 4'],
  emberorb: ['M12 6a6 6 0 1 0 .1 0', 'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19'],
  rimering: ['M12 8a4 4 0 1 0 .1 0', 'M12 1v4M12 19v4M1 12h4M19 12h4M4 4l3 3M17 17l3 3M20 4l-3 3M7 17l-3 3'],
  arcstorm: ['M3 6l5 3-2 4 6-2-1 5 6-3-1 5 5 2'],
  cinderstep: ['M5 20c0-5 3-6 3-10 3 2 4 5 3 10', 'M13 12h8M17 8l4 4-4 4'],
  fallingsun: ['M15 11a5 5 0 1 0 .1 0', 'M10 11 4 3M14 10 9 2M8 15 2 8'],
  raise: ['M7 21v-7l-2-4M7 14V7M10 14V5M13 14V6M16 15V8M16 15l3-3M7 21h8c2-2 1-4 1-6'],
  corpsebloom: ['M12 12a2.5 2.5 0 1 0 .1 0', 'M12 11c-4-3-3-8 0-9 3 1 4 6 0 9ZM11 13c-4-1-8 2-8 5 3 2 8 0 8-5ZM13 13c4-1 8 2 8 5-3 2-8 0-8-5Z'],
  bonegarden: ['M4 20C4 13 5 9 7 5c1 5 1 9 0 15M10 20c0-8 1-13 2-17 1 4 2 9 2 17M17 20c-1-6-1-10 0-15 2 4 3 8 3 15'],
  soulleash: ['M6 6a2.5 2.5 0 1 0 .1 0M18 14a2.5 2.5 0 1 0 .1 0', 'M8 9c6-3 3 9 8 8M7 11c1 6 4 9 9 9'],
  hollowstar: ['f:M12 8.5a3.5 3.5 0 1 0 .1 0', 'M3 14c-1-7 6-11 12-9M21 10c1 7-6 11-12 9M7 4C3 6 2 10 3 14M17 20c4-2 5-6 4-10'],
  weapon: ['M4 20 17 7M14 4l6 6M17 7l3-3M6 15l3 3'],
  helm: ['M5 19V11a7 7 0 0 1 14 0v8h-4v-5H9v5Z'],
  chest: ['M8 4 3 8l2 4 2-1v9h10v-9l2 1 2-4-5-4c-1 2-7 2-8 0Z'],
  gloves: ['M7 21v-7l-2-4 2-1 2 3V5h2v6V3h2v8V4h2v8l1-4h2l-1 7-2 6Z'],
  boots: ['M8 3v11l-3 3v3h7l2-3h5v-3l-5-2V3Z'],
  amulet: ['M5 3c0 7 3 9 7 11 4-2 7-4 7-11', 'M12 14l3 3-3 4-3-4Z'],
  ring: ['M12 9a6 6 0 1 0 .1 0', 'M9 5l3-3 3 3-3 4Z'],
  bag: ['M5 9h14l1 11H4Z', 'M8 9c0-6 8-6 8 0'],
  tree: ['M12 21V11M12 14 6 9M12 12l6-5', 'M12 8a2 2 0 1 0 .1 0M5 6a2 2 0 1 0 .1 0M19 4a2 2 0 1 0 .1 0'],
};
const made = {};
export function drawIcon(g, id, x, y, size, color) {
  const l = (made[id] ||= (P[id] || ['M5 5h14v14H5Z']).map((d) => (d.startsWith('f:') ? [new Path2D(d.slice(2)), true] : [new Path2D(d), false])));
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 1.6;
  g.lineCap = g.lineJoin = 'round';
  for (const [p, f] of l) f ? g.fill(p) : g.stroke(p);
  g.restore();
}
export const icon = (id, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${(P[id] || []).map((d) => (d.startsWith('f:') ? `<path class="f" d="${d.slice(2)}"/>` : `<path d="${d}"/>`)).join('')}</svg>`;
