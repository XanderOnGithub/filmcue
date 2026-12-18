import { browser } from 'wxt/browser';
import { toTsv } from '@/lib/export';
import { clearRows, loadRows } from '@/lib/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface PageStatus { product: boolean; shown: boolean }

/** Asks the FilmCue script on the active tab. It only exists on amazon.com pages, so an error means "not here". */
async function pageStatus(tabId: number): Promise<PageStatus | null> {
  try {
    const reply = await browser.tabs.sendMessage(tabId, { filmcue: 'status' });
    return reply && typeof reply.product === 'boolean' ? reply : null;
  } catch { return null; }
}

async function refresh() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const status = tab?.id === undefined ? null : await pageStatus(tab.id);
  $('show').hidden = true;
  if (!status) $('status').textContent = 'Open an Amazon product page and FilmCue appears in the bottom-right corner. If one is already open, refresh it once.';
  else if (!status.product) $('status').textContent = 'This Amazon page is not a product page. Open a product to see its card.';
  else if (status.shown) $('status').textContent = 'The card is showing on this page.';
  else { $('status').textContent = 'The card is closed on this page.'; $('show').hidden = false; }
  const n = (await loadRows()).length;
  $('saved').textContent = `${n} ${n === 1 ? 'product' : 'products'} saved on this computer`;
}

$('show').addEventListener('click', async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await browser.tabs.sendMessage(tab.id, { filmcue: 'show' }).catch(() => undefined);
  window.close();
});

$('copy').addEventListener('click', async () => {
  const rows = await loadRows();
  if (!rows.length) { $('saved').textContent = 'Nothing to copy yet'; return; }
  await navigator.clipboard.writeText(toTsv(rows));
  $('saved').textContent = `Copied ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}. Paste into a spreadsheet.`;
});

$('clear').addEventListener('click', async () => { await clearRows(); await refresh(); });

void refresh();
