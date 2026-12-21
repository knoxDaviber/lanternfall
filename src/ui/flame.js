// B2: the loading flame. Fills with the progress and flickers with transform and opacity only,
// so it keeps moving while the main thread builds.
export function flame() {
  const box = document.createElement('div');
  box.className = 'lf-flame';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<div class="lf-flame-flicker"><div class="lf-flame-shape"><div class="lf-flame-fill"></div></div></div>';
  return box;
}
export const setFlame = (done) => document.documentElement.style.setProperty('--lf-fill', Math.max(0.08, Math.min(1, done)).toFixed(2));
