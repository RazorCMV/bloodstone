import { test as base, chromium, expect, type Browser, type Page } from '@playwright/test';

/** With CDP_URL the same tests drive a browser that already runs, such as `blood-browser serve --cdp`. */
export const test = process.env.CDP_URL
  ? base.extend<{}, { browser: Browser }>({
      browser: [async ({}, use) => {
        const browser = await chromium.connectOverCDP(process.env.CDP_URL!);
        await use(browser);
        await browser.close();
      }, { scope: 'worker' }],
    })
  : base;
export { expect };

export type Drawn = { text: string; x: number; y: number; w: number };
declare global { interface Window { __drawn: Drawn[] } }

/** The note starts right of the sidebar; the same words can also be in the file tree. */
const NOTE_LEFT = 330;

/**
 * Records the text of the last frame. The page tells screen readers the same words, but not where they stand,
 * and it could be wrong while the picture is right. So the tests read the drawing calls. Every frame begins with a fill of the whole canvas.
 */
function record() {
  window.__drawn = [];
  const pen = CanvasRenderingContext2D.prototype;
  const { fillText, fillRect } = pen;
  pen.fillRect = function (x, y, w, h) {
    if (this.canvas.isConnected && x === 0 && y === 0 && w >= this.canvas.clientWidth - 1 && h >= this.canvas.clientHeight - 1) window.__drawn = [];
    return fillRect.call(this, x, y, w, h);
  };
  pen.fillText = function (text: string, x: number, y: number, most?: number) {
    if (this.canvas.isConnected) {
      const w = this.measureText(text).width;
      const left = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x;
      window.__drawn.push({ text, x: left, y, w });
    }
    return most === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, most);
  };
}

export class App {
  readonly errors: string[] = [];
  constructor(readonly page: Page) {
    page.on('console', m => { if (m.type() === 'error') this.errors.push(`console: ${m.text()}`); });
    page.on('pageerror', e => this.errors.push(`page: ${e.message}`));
  }

  async open() {
    await this.page.addInitScript(record);
    await this.page.goto('');
    // The page enables its toolbar once the wasm module has opened the vault.
    await expect(this.page.getByRole('button', { name: 'Graph', exact: true })).toBeEnabled({ timeout: 20_000 });
    await expect(this.page).toHaveTitle(/^Home –/);
    await this.shows('Loose thoughts go to', { inNote: true });
  }

  /** The example notes, as the page hands them to the app. */
  held(): Promise<{ notes: { path: string; text: string }[] }> { return this.page.evaluate(async () => (await fetch('notes.json')).json()); }

  tool(name: string) { return this.page.getByRole('toolbar').getByRole('button', { name, exact: true }); }

  /** What the page keeps in this browser. */
  kept() { return this.page.evaluate(() => Object.values(localStorage).join('\n')); }

  drawn() { return this.page.evaluate(() => window.__drawn); }
  /** All text of the frame, or of the note's side of it. */
  async text(inNote = false) {
    return (await this.drawn()).filter(d => !inNote || d.x >= NOTE_LEFT).map(d => d.text).join('\n');
  }
  async shows(text: string | RegExp, { inNote = false } = {}) {
    const poll = expect.poll(() => this.text(inNote));
    await (typeof text === 'string' ? poll.toContain(text) : poll.toMatch(text));
  }
  async hides(text: string) { await expect.poll(() => this.text()).not.toContain(text); }

  /** Clicks text on the canvas that was drawn exactly so. */
  async clickText(text: string, { inNote = false } = {}) {
    const find = async () => (await this.drawn()).find(d => d.text === text && (!inNote || d.x >= NOTE_LEFT));
    await expect.poll(find, { message: `"${text}" is drawn` }).toBeTruthy();
    const at = (await find())!;
    await this.canvas.click({ position: { x: at.x + at.w / 2, y: at.y - 4 } });
  }

  get canvas() { return this.page.getByRole('application'); }

  async quickOpen(name: string) {
    await this.page.keyboard.press('Control+o');
    await this.shows('Open a note');
    await this.page.keyboard.type(name);
    await this.shows(new RegExp(`^${name}$`, 'm'));
    await this.page.keyboard.press('Enter');
    await expect(this.page).toHaveTitle(new RegExp(`^${name} –`));
  }
}
