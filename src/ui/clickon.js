// B2: what a press does on the notice, death and results screens. Pure: screens.js feeds it the events.
export const ARM = 0.7; // seconds: the player is still shooting when death and results appear
const WAITS = ['death', 'results'];
const KEYS = ['Enter', 'NumpadEnter', 'Space'];

export const newScreen = (t, ready = true) => ({ shown: t, ready, down: false, queued: false });

/** event: {type: 'down'|'click'|'key'|'pad'|'ready', t, target: 'page'|'go' (the main line)|'other' (another link), key, repeat}.
 *  act: 'go' do the main thing, 'queue' remember it, 'block' swallow the event, null leave the event alone. */
export function clickOn(screen, state, ev) {
  const armed = !WAITS.includes(screen) || ev.t - state.shown >= ARM;
  const out = (act, change) => ({ state: change ? { ...state, ...change } : state, act });
  const main = () => (state.ready ? out('go') : out('queue', { queued: true }));
  if (ev.type === 'ready') return out(state.queued ? 'go' : null, { ready: true, queued: false });
  if (ev.type === 'down') return out(null, { down: armed });
  if (ev.type === 'pad') return armed ? main() : out(null);
  if (ev.type === 'key') {
    if (!KEYS.includes(ev.key) || (ev.target === 'other' && armed)) return out(null);
    return !armed || ev.repeat ? out('block') : main();
  }
  if (ev.type === 'click') {
    if (!armed || !state.down) return out('block');
    if (ev.target === 'other') return out(null);
    return ev.target === 'go' && state.ready ? out(null) : main();
  }
  return out(null);
}
