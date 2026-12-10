// "Know your style": collect screenshots of album covers. Images stay in the browser.
// Reading the covers needs Claude's vision model, which comes with the API step.

const MAX = 12;

export function initStyleMode({ $ }) {
  const input = $('shot-input');
  const zone = $('dropzone');
  const list = $('shots');
  const analyze = $('analyze');
  const msg = $('style-msg');
  const shots = []; // { file, url }

  input.addEventListener('change', () => {
    add([...input.files]);
    input.value = '';
  });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-over');
    add([...e.dataTransfer.files]);
  });

  function add(files) {
    const images = files.filter((f) => f.type.startsWith('image/'));
    const skipped = files.length - images.length;
    const room = MAX - shots.length;
    images.slice(0, room).forEach((file) => shots.push({ file, url: URL.createObjectURL(file) }));
    const notes = [];
    if (skipped) notes.push(`${skipped} file${skipped > 1 ? 's weren’t images' : ' wasn’t an image'}.`);
    if (images.length > room) notes.push(`Only ${MAX} screenshots fit, so I kept the first ${MAX}.`);
    msg.textContent = notes.join(' ');
    render();
  }

  function render() {
    list.replaceChildren(...shots.map((s, i) => {
      const li = document.createElement('li');
      const img = document.createElement('img');
      img.src = s.url;
      img.alt = `Album screenshot ${i + 1}`;
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.setAttribute('aria-label', `Remove screenshot ${i + 1}`);
      del.addEventListener('click', () => {
        URL.revokeObjectURL(s.url);
        shots.splice(i, 1);
        render();
        msg.textContent = '';
      });
      li.append(img, del);
      return li;
    }));
    analyze.disabled = shots.length === 0;
    analyze.textContent = shots.length ? `Find music from these ${shots.length}` : 'Find music from these';
  }

  analyze.addEventListener('click', () => {
    msg.textContent = 'Next step: Claude will read these covers and pick songs that match them. That needs the Claude API key, which isn’t connected yet. Your screenshots stay in this browser until then.';
  });

  return { count: () => shots.length };
}
