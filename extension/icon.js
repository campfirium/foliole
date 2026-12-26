/** Draws the extension's button for one tab: growing while the page is saved, then marked with how it went. */

// The Foliole leaf, in a square of 1024.
export const LEAF_PATH = 'M862 98C800 135 720 165 640 180 440 220 300 240 215 400 150 530 165 640 196 735 290 500 430 420 678 286'
  + ' 430 450 290 470 190 800 175 850 165 880 161 905 157 940 195 940 198 915 210 850 225 800 300 785'
  + ' 420 765 500 755 600 680 780 540 790 340 845 160Q870 100 862 98Z';
const LEAF_COLOR = '#8da56d';
const LEAF_TOP = 92;
const LEAF_BOTTOM = 932;
const SIZES = [16, 32];
const MARKS = {
  done: { color: '#2f8a5d', path: 'M625 740l78 78 142-158' },
  warning: { color: '#d9951f', path: 'M735 610v140M735 852v1' }
};
const GROWTH_STEPS = 9;
// The full leaf stays for a moment before it grows again.
const GROWTH_FRAMES = GROWTH_STEPS + 4;
const FRAME_MS = 110;

/** One size of the button. `grown` is the part of the leaf that is filled, from its stem up. */
function draw(size, { grown = 1, mark }) {
  const context = new OffscreenCanvas(size, size).getContext('2d');
  context.scale(size / 1024, size / 1024);
  const leaf = new Path2D(LEAF_PATH);
  context.fillStyle = LEAF_COLOR;
  context.save();
  if (grown < 1) {
    context.globalAlpha = 0.32;
    context.fill(leaf);
    context.globalAlpha = 1;
    context.beginPath();
    context.rect(0, LEAF_BOTTOM - (LEAF_BOTTOM - LEAF_TOP) * grown, 1024, 1024);
    context.clip();
  }
  context.fill(leaf);
  context.restore();
  if (mark) {
    context.fillStyle = mark.color;
    context.beginPath();
    context.arc(735, 735, 245, 0, 2 * Math.PI);
    context.fill();
    Object.assign(context, { lineCap: 'round', lineJoin: 'round', lineWidth: 62, strokeStyle: '#fff' });
    context.stroke(new Path2D(mark.path));
  }
  return context.getImageData(0, 0, size, size);
}

const drawSizes = (look) => Object.fromEntries(SIZES.map((size) => [size, draw(size, look)]));

/** The running animation of each tab. */
const growing = new Map();

// A tab closed meanwhile has no button left to draw.
const setIcon = (tabId, icon) => chrome.action.setIcon({ tabId, ...icon }).catch(() => undefined);

/** `state` is `busy`, `done` (the page is in the library), `warning` (it is not) or `idle`. */
export async function showIcon(tabId, state) {
  clearInterval(growing.get(tabId));
  growing.delete(tabId);
  if (state === 'busy') {
    let frame = 0;
    const grow = () => {
      const step = frame % GROWTH_FRAMES;
      frame += 1;
      if (step <= GROWTH_STEPS) void setIcon(tabId, { imageData: drawSizes({ grown: step / GROWTH_STEPS }) });
    };
    grow();
    growing.set(tabId, setInterval(grow, FRAME_MS));
    return;
  }
  const mark = MARKS[state];
  await setIcon(tabId, mark ? { imageData: drawSizes({ mark }) } : { path: chrome.runtime.getManifest().action.default_icon });
}
