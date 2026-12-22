// B7: the goal on arrival (large, top centre, 2 s) and the pale marker on the thing it names.
export function createGoal(root) {
  const line = document.createElement('div');
  line.className = 'lf-goal';
  const mark = document.createElement('div');
  mark.className = 'lf-goal-mark';
  mark.hidden = true;
  root.append(line, mark);
  let timer = 0;
  return {
    say(text) {
      clearTimeout(timer);
      line.textContent = text;
      line.classList.add('lf-goal--on');
      timer = setTimeout(() => line.classList.remove('lf-goal--on'), 2000);
    },
    /** at: {x, y} in px, or null */
    mark(at) {
      mark.hidden = !at;
      if (at) mark.style.transform = `translate(${at.x}px, ${at.y}px)`;
    },
    clear() { clearTimeout(timer); line.classList.remove('lf-goal--on'); mark.hidden = true; },
  };
}
