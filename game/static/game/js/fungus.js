import { TAU, rng } from './util.js';

// Granular matter: turbulence frays the edges, then is lit as a relief.
const FILTER = `
<svg width="0" height="0" style="position:absolute"><filter id="fungus-grain" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="4" result="lumps"/>
  <feDisplacementMap in="SourceGraphic" in2="lumps" scale="13" xChannelSelector="R" yChannelSelector="G" result="frayed"/>
  <feTurbulence type="fractalNoise" baseFrequency=".42" numOctaves="3" seed="9" result="grain"/>
  <feDiffuseLighting in="grain" surfaceScale="2.6" diffuseConstant="1.25" lighting-color="#f4f2e8" result="relief">
    <feDistantLight azimuth="225" elevation="52"/>
  </feDiffuseLighting>
  <feComposite in="frayed" in2="relief" operator="arithmetic" k1=".95" k2=".3" k3="0" k4="0" result="lit"/>
  <feComposite in="lit" in2="frayed" operator="in"/>
</filter></svg>`;

/** Places the fungus of a room; its whole look lives in fungus.css. */
export function growFungus(props, room) {
  const random = rng(room.seed * 131);
  const [dome] = room.props;
  const width = dome.rx * 2;
  const height = dome.ry * 2;
  const parts = [];

  // Alveoli packed by dart throwing, large ones first, foreshortened near the edge.
  const cells = [];
  for (let i = 0; i < 2600; i++) {
    const size = 58 - 44 * Math.min(1, i / 2100) + random() * 8;
    const a = random() * TAU;
    const d = Math.sqrt(random()) * .97;
    const x = width / 2 + Math.cos(a) * d * width / 2;
    const y = height / 2 + Math.sin(a) * d * height / 2;
    const flat = 1 - d * d * .45;
    if (cells.every((c) => Math.hypot(c.x - x, c.y - y) > (c.size + size * flat) * .53 + 2.5)) cells.push({ x, y, size: size * flat, a, d });
  }
  for (let i = 0; i < 26; i++) {
    const a = random() * TAU;
    const d = Math.sqrt(random()) * .45;
    parts.push(`<i class="hyphae" style="left:${50 + Math.cos(a) * d * 100}%;top:${50 + Math.sin(a) * d * 100}%;--size:${14 + random() * 34}px"></i>`);
  }
  for (const c of cells) {
    parts.push(`<i class="alveolus" style="left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;--size:${c.size.toFixed(1)}px;--squash:${(1.05 - c.d * .32).toFixed(2)};--turn:${(c.a + Math.PI / 2).toFixed(2)}rad"></i>`);
  }
  props.insertAdjacentHTML('beforeend', `${FILTER}
    <div class="fungus" style="left:${room.x}px;top:${room.y}px;width:${width}px;height:${height}px">
      <div class="fungus-body">${parts.join('')}</div>
    </div>`);
  return props.lastElementChild;
}
