// B1: one way into play. Lock the mouse (inside the click) and aim at the middle of the screen, so the view starts straight.
// Give `input` on a retry: ducks and keys held at the death are dropped.
export function startAim({ lock, setAim, width, height, run, input }) {
  lock();
  setAim(width / 2, height / 2);
  if (run) { run.aim = { x: 0, y: 0 }; run.grabTilt = 0; }
  if (input) for (const k of ['duck', 'duckKey', 'duckMouse', 'duckPad', 'duckTouch', 'shutTouch', 'flare', 'shut', 'shutKey']) input[k] = false;
}
