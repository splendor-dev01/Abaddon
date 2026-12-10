// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { $ } from '../core/util';
(async function () {
  if (!window.claude || !window.claude.use) return;
  try {
    const ui = await window.claude.use('ui');
    if (!ui) return;
    const btn = $('recruit');
    let cur = null;
    const ctl = await ui.share({
      at: btn,
      change(s) {
        cur = s;
        btn.hidden = !s;
      },
    });
    btn.addEventListener('click', () => {
      ctl.set({ open: !(cur && cur.open) }).catch(() => {});
    });
  } catch (e) {}
})();
