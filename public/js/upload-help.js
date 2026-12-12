// How to get your listening history, for the "New upload" and "Upload export" buttons.
// On a computer it pops up while you hover (or tab onto) the button, and clicking still
// opens the file picker. On a phone, tapping the button shows the steps first and asks
// whether to go ahead and pick the file.
import { getService, onServiceChange } from './service.js';

const STEPS = {
  apple: {
    title: 'Get your Apple Music history',
    steps: [
      'Go to <a href="https://privacy.apple.com" target="_blank" rel="noopener">privacy.apple.com</a> and sign in.',
      'Choose <b>Request a copy of your data</b>.',
      'Tick <b>Apple Media Services information</b> and send the request.',
      'Apple emails you a download within about a week. Open it and upload <b>Apple Music Play Activity.csv</b>.'
    ]
  },
  spotify: {
    title: 'Get your Spotify history',
    steps: [
      'Go to <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener">spotify.com/account/privacy</a> and log in.',
      'Under <b>Download your data</b>, tick <b>Account data</b> (about 5 days), or <b>Extended streaming history</b> for everything (up to 30 days).',
      'Press <b>Request data</b> and confirm the email Spotify sends.',
      'When it arrives, upload the <b>StreamingHistory_music</b> files. You can pick them all at once.'
    ]
  }
};

const html = () => {
  const { title, steps } = STEPS[getService()];
  return `<p class="help-title">${title}</p><ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol>`;
};

export function initUploadHelp({ pick }) {
  const phone = window.matchMedia('(pointer: coarse), (max-width: 639px)');
  const buttons = [...document.querySelectorAll('[data-pick-file]')];

  // Computer: a pop-up under the button while the cursor is on it (or on the pop-up itself).
  const pop = document.createElement('div');
  pop.className = 'upload-help';
  pop.id = 'upload-help';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  document.body.append(pop);
  let hideTimer;
  let anchor = null;
  function show(btn) {
    if (phone.matches) return;
    clearTimeout(hideTimer);
    anchor = btn;
    pop.innerHTML = html();
    pop.hidden = false;
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    const left = Math.min(Math.max(12, r.right - w), window.innerWidth - w - 12);
    pop.style.left = `${left + window.scrollX}px`;
    pop.style.top = `${r.bottom + window.scrollY + 10}px`;
    pop.style.setProperty('--arrow-x', `${r.left + r.width / 2 - left}px`);
    btn.setAttribute('aria-describedby', pop.id);
  }
  const hideSoon = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { pop.hidden = true; anchor?.removeAttribute('aria-describedby'); }, 180);
  };
  pop.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  pop.addEventListener('mouseleave', hideSoon);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pop.hidden = true; });

  // Phone: the same steps in a small window, with a choice to go ahead.
  const dialog = document.createElement('dialog');
  dialog.className = 'upload-dialog';
  dialog.innerHTML = '<div class="help-body"></div><div class="help-actions"><button type="button" class="btn-outline" value="no">Not now</button><button type="button" class="btn-solid" value="go">Choose my file</button></div>';
  document.body.append(dialog);
  dialog.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.value;
    if (e.target === dialog || v === 'no') dialog.close();
    if (v === 'go') { dialog.close(); pick(); }
  });

  buttons.forEach((btn) => {
    btn.addEventListener('mouseenter', () => show(btn));
    btn.addEventListener('focus', () => show(btn));
    btn.addEventListener('mouseleave', hideSoon);
    btn.addEventListener('blur', hideSoon);
    btn.addEventListener('click', () => {
      if (!phone.matches) { pop.hidden = true; return pick(); }
      dialog.querySelector('.help-body').innerHTML = html();
      dialog.showModal();
    });
  });
  onServiceChange(() => { if (!pop.hidden && anchor) show(anchor); });
}
