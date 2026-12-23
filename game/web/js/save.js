/** Characters live in a file on the PC, written by the game's window. In a plain
 * browser they stay in the browser. */
const KEY = 'gravelight-save',
  token = new URLSearchParams(location.search).get('k');
export const blank = () => ({
  v: 1,
  at: 0,
  chars: [],
  set: { quality: 'high', vol: 0.7, mus: 0.5, shake: 1, numbers: true, glow: 1, pixels: 'fine' },
});
export const Save = {
  data: blank(),
  note: '',
  async load() {
    let a = null,
      b = null;
    if (!token)
      try {
        b = JSON.parse(localStorage.getItem(KEY));
      } catch {
        /* unreadable */
      }
    if (token)
      try {
        const r = await fetch('/save', { headers: { 'X-Key': token } });
        if (r.ok) {
          const t = await r.text();
          if (t) a = JSON.parse(t);
        }
      } catch {
        this.note = 'The save file could not be read.';
      }
    const d = [a, b].filter((x) => x?.v === 1 && Array.isArray(x.chars)).sort((x, y) => (y.at || 0) - (x.at || 0))[0];
    if (d) this.data = { ...blank(), ...d, set: { ...blank().set, ...d.set } };
    return this.data;
  },
  /** Writes one version at a time, always ending with the newest. */
  async store() {
    this.data.at = Date.now();
    const t = JSON.stringify(this.data);
    if (!token) {
      try {
        localStorage.setItem(KEY, t);
      } catch {
        /* storage is full or off */
      }
      return;
    }
    this.wait = t;
    if (this.busy) return;
    this.busy = true;
    while (this.wait) {
      const w = this.wait;
      this.wait = null;
      try {
        const r = await fetch('/save', { method: 'PUT', headers: { 'X-Key': token }, body: w });
        this.failed = !r.ok;
      } catch {
        this.failed = true;
      }
    }
    this.busy = false;
  },
};
