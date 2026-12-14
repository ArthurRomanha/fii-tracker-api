import { del, get, list, put } from '@vercel/blob';

const PREFIX = 'fii-track/cotacoes/';
const MAX_DATES = 5;
const CURRENT_QUOTES_PATH = 'fii-track/cache/cotacoes-atuais.json';

function blobPath(date) {
  return `${PREFIX}${date}.json`;
}

function dateFromBlob(blob) {
  const match = blob.pathname.match(/^fii-track\/cotacoes\/(\d{4}-\d{2}-\d{2})\.json$/);
  return match ? match[1] : null;
}

async function listQuoteBlobs() {
  const blobs = [];
  let cursor;

  do {
    const page = await list({ prefix: PREFIX, limit: 1000, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return blobs
    .map((blob) => ({ blob, date: dateFromBlob(blob) }))
    .filter((entry) => entry.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function readDay(date) {
  const result = await get(blobPath(date), { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return JSON.parse(await new Response(result.stream).text());
}

export async function readHistory() {
  const entries = await listQuoteBlobs();
  const latest = entries.slice(-MAX_DATES);
  const history = {};

  for (const { date } of latest) {
    const rows = await readDay(date);
    if (rows) history[date] = rows;
  }

  return history;
}

export async function readCurrentQuoteCache() {
  const result = await get(CURRENT_QUOTES_PATH, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;

  try {
    return JSON.parse(await new Response(result.stream).text());
  } catch {
    return null;
  }
}

export async function saveCurrentQuoteCache(cache) {
  await put(CURRENT_QUOTES_PATH, JSON.stringify(cache), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json; charset=utf-8',
    cacheControlMaxAge: 60,
  });
}

export async function saveDays(payload) {
  const insertedDates = Object.keys(payload).sort();

  // One private Blob per date avoids overwriting unrelated days in concurrent calls.
  for (const date of insertedDates) {
    await put(blobPath(date), JSON.stringify(payload[date]), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json; charset=utf-8',
      cacheControlMaxAge: 60,
    });
  }

  const allEntries = await listQuoteBlobs();
  const removed = allEntries.slice(0, Math.max(0, allEntries.length - MAX_DATES));
  if (removed.length > 0) {
    await del(removed.map(({ blob }) => blob.pathname));
  }

  const storedDates = (await listQuoteBlobs()).map(({ date }) => date);
  return {
    insertedDates,
    removedDates: removed.map(({ date }) => date),
    storedDates,
  };
}
