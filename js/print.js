// Optional contact details for the printed CV. Entries live in sessionStorage (this tab only), are never sent anywhere and are
// shown only in print (#print-contact is hidden on screen). Without entries the printout is unchanged.
const KEY = 'printInfo';
function load() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
}
function save(data) {
  try {
    if (Object.values(data).some(Boolean)) sessionStorage.setItem(KEY, JSON.stringify(data));
    else sessionStorage.removeItem(KEY);
  } catch (e) { /* storage unavailable: the entries still print during this visit */ }
}
export function initPrintOptions() {
  const out = document.getElementById('print-contact');
  const inputs = [...document.querySelectorAll('[data-print-field]')];
  if (!out || !inputs.length) return;
  const render = () => {
    const parts = inputs.map((i) => i.value.trim()).filter(Boolean);
    out.replaceChildren(...parts.flatMap((p, n) => {
      const s = document.createElement('span');
      s.textContent = p;
      return n ? [document.createTextNode(' \u00b7 '), s] : [s];
    }));
    out.hidden = !parts.length;
  };
  const saved = load();
  inputs.forEach((i) => {
    const v = saved[i.dataset.printField];
    if (typeof v === 'string') i.value = v.slice(0, i.maxLength > 0 ? i.maxLength : 200);
    i.addEventListener('input', () => {
      save(Object.fromEntries(inputs.map((x) => [x.dataset.printField, x.value.trim()])));
      render();
    });
  });
  render();
  document.getElementById('po-print')?.addEventListener('click', () => window.print());
}
