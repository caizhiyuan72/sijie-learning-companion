const paths = {
  bulb: "M9 17v-1c0-1.5-4-3-4-7a7 7 0 1 1 14 0c0 4-4 5.5-4 7v1ZM10 21h4M12 17v-5l-2-2m2 2 2-2",
  pen: "M16 4l4 4M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16zM4 16l4 4",
  bubble: "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 10h10M7 14h6",
  trail: "M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4-1v5l3 2",
  more: "M4 12h.1M12 12h.1M20 12h.1",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  swap: "M3 10a9 9 0 0 1 15-5l2 2V2m0 5h-5M21 14a9 9 0 0 1-15 5l-2-2v5m0-5h5",
  image:
    "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 5-6 4 5M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  close: "M5 5l14 14M19 5 5 19",
  check: "M4 12l5 5L20 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  spark: "M10 3Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-10Zm9-2v6m-3-3h6",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
};
export const icon = (key) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${key === "more" ? 3.6 : 1.8}"><path d="${paths[key]}"/></svg>`;
const spark = (x, y, r = 1) =>
  `<path transform="translate(${x} ${y}) scale(${r})" fill="#f5c75e" stroke="none" d="M0-11Q1-1 9 0Q1 1 0 11Q-1 1-9 0Q-1-1 0-11"/>`;

// A folded notebook companion, drawn in the same coordinate system in every pose.
export function buddy(mood = "think") {
  const mouths = {
    think: "M53 58q4 3 8-1",
    ask: "M55 59q3-5 7-1",
    find: "M54 56q5 9 10 0Z",
    aha: "M55 56a3 4 0 1 0 6 0a3 4 0 1 0-6 0",
    work: "M52 58h8",
    happy: "M51 55q7 12 14 0Z",
  };
  return `<svg class="buddy ${mood}" viewBox="0 0 120 100" fill="none" stroke="#103f36" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="57" cy="90" rx="39" ry="4" fill="#103f36" opacity=".1" stroke="none"/>
    <path d="M35 73l-3 10q-13 5-5 7h12l4-14m19 1 3 12h13q6-4-5-7l-2-9" fill="#103f36"/>
    <g class="tilt"><path d="M26 29Q30 16 43 15l27 1q9 0 12 14l7 34q2 13-11 14H25Q9 76 15 59Z" fill="#8cd2a9"/>
    <path d="M38 23q4-10 16-9l18 1q9 0 12 12l8 35q3 14-10 15H37q-16-1-10-19Z" fill="#fffdee"/>
    <path d="M43 15q-3-9 9-9 7 0 7 8" stroke-width="3.5"/>
    <g class="blink" fill="#103f36">${mood === "happy" ? '<path fill="none" d="M43 46q4-7 8 0m14 0q4-7 8 0"/>' : '<ellipse cx="47" cy="45" rx="1.6" ry="3.5"/><ellipse cx="69" cy="44" rx="1.6" ry="3.5"/>'}</g>
    <path d="${mouths[mood]}" stroke-width="2.6"/><path d="M37 53h5m31-1h5" stroke="#efaa72" stroke-width="4"/>
    <path d="M19 52Q6 55 11 65t10-6" fill="#fffcee"/>
    <g class="pencil" transform="rotate(24 88 60)"><path fill="#f6bf43" d="M82 25h12v48l-6 12-6-12Z"/><path fill="#ffb091" d="M82 31V21q0-4 4-4h4q4 0 4 4v10Z"/><path d="M82 36h12m-12 36h12m-6 8v4"/><path d="M86 40v24" stroke="#fff2b4" stroke-width="2"/></g>
    <path d="M79 63q-2-7 7-9t10 5q-1 6-11 8Z" fill="#fffcee"/></g>
    ${mood === "ask" ? '<text x="91" y="19" stroke="none" font-size="21" fill="#103f36">?</text>' : spark(16, 21, 0.9) + spark(104, 63, 0.6)}
  </svg>`;
}

function shop() {
  return `<g stroke="#133f37" stroke-width="2.3" stroke-linejoin="round">
 <path fill="#0c352e" d="m135 173 71-15 140 19-59 17-151-8Z"/>
 <path fill="#f4ecd3" d="M151 88h142v91H151z"/><path fill="#92c3a4" d="M293 88l29-9v89l-29 11Z"/>
 <path fill="#36735d" d="M300 107l16-5v35l-16 5Z"/>
 <path fill="#25574b" d="M163 108h72v46h-72zM246 107h33v72h-33z"/>
 <path fill="#9acfb7" d="M250 112h25v40h-25Z"/><path stroke="#ffefbf" d="M271 158v5M177 114l-9 9m18-8-16 16m100-15-14 15"/>
 <path fill="#efaf45" d="M178 150v-17h17v17Zm20 0v-12h18v12Zm12-13v-14h14v14Z"/>
 <path fill="#fff2ce" d="M159 151h80v7h-80zM143 178h155v7H143z"/>
 <path fill="#d59a4d" d="M300 94l26-10-13-32-24 9Z"/>
 ${Array.from({ length: 9 }, (_, i) => `<path fill="${i % 2 ? "#fff4d6" : "#edab47"}" d="M${139 + i * 18} 90l${16 - i * 1.4}-35h16.6l${-14.6 + i * 1.4} 35v4a9 9 0 0 1-18 0Z"/>`).join("")}
 <path fill="#f9eac5" d="M154 49h153v9H154z"/><path fill="#cf9551" d="M307 58l9-3v-8l-9 2z"/>
 <path fill="#fff8df" d="M188 25h83v28h-83z"/><text x="229" y="46" text-anchor="middle" fill="#164c3c" stroke="none" font-size="19" font-family="Georgia" font-weight="bold">π mart</text>
 <path fill="#75b68d" d="M145 159q-24-5-22-18t14 6q-7-28 3-27t5 26q6-19 12-13t-12 26"/>
 <path fill="#e59654" d="M129 154h25l-4 25h-16Z"/>
 <path fill="#fff0cb" d="M279 186l7-35h24l6 34h-9l-2-15-4 16Z"/><path fill="#24634e" d="M283 182l6-27h15l-5 27z"/>
 <path stroke="#ffd270" d="M289 173l9-10m-9 1h1m6 9h1"/>
 </g>`;
}
function scale() {
  return `<g stroke="#123b33" stroke-width="2"><path d="M210 156l12-83 17 83Z" fill="#92cda8"/>
 <rect x="185" y="154" width="80" height="12" rx="5" fill="#fff2ca"/>
 <path d="M150 74H300M150 74l-36 51h72L150 74m150 0-36 51h72l-36-51" stroke="#fbf4d3"/>
 <circle cx="222" cy="74" r="9" fill="#f2b84b"/>
 <rect x="131" y="101" width="35" height="26" rx="4" fill="#ffefa9"/>
 <text x="149" y="121" stroke="none" text-anchor="middle" fill="#123b33" font-family="Georgia" font-size="24" font-style="italic">x</text>
 <path fill="#f4b94e" d="M113 125h74a40 25 0 0 1-74 0m150 0h74a40 25 0 0 1-74 0"/>
 <path d="M281 124l8-18h22l8 18z" fill="#fff1cc"/><circle cx="300" cy="101" r="5" stroke="#f9bf51"/>
 </g>`;
}
function dice(x, y, rotate) {
  return `<g transform="translate(${x} ${y}) rotate(${rotate})" stroke="#103f36" stroke-width="2.5">
 <path fill="#fff1c9" d="M0 0h64v64H0z"/><path fill="#f4b545" d="M0 0l26-19h64L64 0Z"/><path fill="#91cfa7" d="M64 0l26-19v64L64 64Z"/>
 ${[
   [15, 15],
   [49, 15],
   [32, 32],
   [15, 49],
   [49, 49],
   [44, -9],
   [77, 5],
   [77, 40],
 ]
   .map(([x, y]) => `<circle fill="#103f36" cx="${x}" cy="${y}" r="4"/>`)
   .join("")}</g>`;
}
export function scene(kind) {
  const geo = ["road", "area", "garden"].includes(kind);
  const prob = kind === "dice";
  const graph = ["curve", "line", "axis", "quad"].includes(kind);
  const math = kind === "balance" ? "a = b" : prob ? "P(A)" : geo ? "S = a · b" : graph ? "y = f(x)" : "f(x)";
  return `<svg class="scene" viewBox="0 0 400 216" aria-hidden="true" fill="none" stroke-linejoin="round" stroke-linecap="round">
 <defs><pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M0 22V0H22" stroke="#a7efd1" opacity=".16"/></pattern></defs>
 <path fill="url(#grid)" d="M33 0H400V216H33z"/>
 ${spark(89, 62) + spark(358, 129, 0.82) + spark(323, 24, 0.55) + spark(55, 160, 0.6)}
 <g stroke="#b9e7cb" stroke-width="1.5" opacity=".85"><path d="M34 182h346l-7-5m7 5-7 5M64 197V25l-5 8m5-8 5 8"/>
 <path stroke-dasharray="5 6" d="M86 180Q225 -111 365 179"/>
 <path d="M97 182v5m43-5v5m43-5v5m43-5v5m43-5v5m43-5v5m43-5v5"/></g>
 <g fill="#d8efda" font-family="Georgia,serif" font-style="italic" font-size="17"><text x="48" y="26">y</text><text x="378" y="200">x</text><text x="98" y="102" transform="rotate(-16 98 102)">${math}</text></g>
 <g class="figure">${kind === "balance" ? scale() : prob ? dice(134, 86, -13) + dice(244, 81, 17) : geo ? `<g stroke="#fcf6d8" stroke-width="2"><path d="M110 134l78-78 150 28-78 78z" fill="#42926b"/><path fill="#fff0bc" d="M173 147l31-31-64-12 10-10 64 12 36-36 14 2-36 37 69 13-11 10-68-13-31 31Z"/><path d="M110 134l78-78 150 28-78 78z" stroke-dasharray="4 5"/><circle cx="188" cy="56" r="6" fill="#f5b84c"/><path d="M110 134 188 56 260 162z" stroke="#ffcc64" fill="#ffcc6436"/></g>` : graph ? `<path d="M121 25Q226 310 338 24" stroke="#ffcc64" stroke-width="4"/><circle cx="228" cy="167" r="7" fill="#fff5d2"/><circle cx="163" cy="116" r="6" fill="#ffcc64"/><path stroke="#ffcc64" stroke-dasharray="4 4" d="M163 116V182M228 167H64"/>` : shop()}</g></svg>`;
}
