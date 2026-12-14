import { readCurrentQuoteCache, saveCurrentQuoteCache } from './storage.js';

const PROVIDER_URL = 'https://api.cotacoeshoje.com/v1/quote/';
const CACHE_TTL_MS = 20 * 60 * 1000;
const MAX_TICKERS = 50;

function validCache(cache) {
  return cache &&
    typeof cache === 'object' &&
    Number.isFinite(Date.parse(cache.updatedAt)) &&
    cache.quotes &&
    typeof cache.quotes === 'object' &&
    !Array.isArray(cache.quotes);
}

async function fetchQuote(ticker, apiKey) {
  const response = await fetch(`${PROVIDER_URL}${encodeURIComponent(ticker)}`, {
    headers: { 'X-API-Key': apiKey },
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new Error(`Provedor respondeu HTTP ${response.status} para ${ticker}.`);
  }

  const body = await response.json();
  const row = Array.isArray(body.results)
    ? body.results.find((item) => String(item.symbol).toUpperCase() === ticker)
    : null;
  const price = Number(row?.regularMarketPrice);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Provedor não retornou uma cotação válida para ${ticker}.`);
  }

  return {
    price,
    providerUpdatedAt: row.regularMarketTime || null,
  };
}

/** Atualiza PrecoAtual com dados externos, usando cache privado compartilhado no Blob. */
export async function applyCurrentQuotes(history) {
  const apiKey = process.env.COTACOES_HOJE_API_KEY;
  if (!apiKey) return history;

  const dates = Object.keys(history).sort();
  const latestDate = dates.at(-1);
  if (!latestDate) return history;

  const rows = history[latestDate];
  const tickers = [...new Set(rows.map((row) => row.Ticker))].slice(0, MAX_TICKERS);
  if (tickers.length === 0) return history;

  let cached;
  try {
    cached = await readCurrentQuoteCache();
  } catch (error) {
    console.error('Não foi possível ler o cache de cotações atuais:', error);
  }

  const isFresh = validCache(cached) &&
    Date.now() - Date.parse(cached.updatedAt) < CACHE_TTL_MS &&
    tickers.every((ticker) => Number.isFinite(cached.quotes[ticker]?.price));

  let quotes = validCache(cached) ? { ...cached.quotes } : {};
  if (!isFresh) {
    // Uma chamada por ticker no plano gratuito; limitar concorrência reduz rajadas.
    for (let index = 0; index < tickers.length; index += 5) {
      const batch = tickers.slice(index, index + 5);
      const results = await Promise.allSettled(batch.map((ticker) => fetchQuote(ticker, apiKey)));
      results.forEach((result, resultIndex) => {
        const ticker = batch[resultIndex];
        if (result.status === 'fulfilled') {
          quotes[ticker] = result.value;
        } else {
          console.error(`Falha ao buscar cotação de ${ticker}:`, result.reason);
        }
      });
    }

    const now = new Date().toISOString();
    const updatedCache = { updatedAt: now, quotes };
    if (tickers.some((ticker) => Number.isFinite(quotes[ticker]?.price))) {
      try {
        await saveCurrentQuoteCache(updatedCache);
      } catch (error) {
        console.error('Não foi possível salvar o cache de cotações atuais:', error);
      }
    }
  }

  const updatedLatestRows = rows.map((row) => {
    const current = quotes[row.Ticker]?.price;
    if (Number.isFinite(current) && current > 0) {
      return { ...row, PrecoAtual: current };
    }

    // Se a fonte externa falhar, conserva o último preço conhecido para o app.
    if (Number.isFinite(row.PrecoAtual) && row.PrecoAtual > 0) return row;
    const previousPrice = dates
      .slice(0, -1)
      .reverse()
      .map((date) => history[date].find((previous) => previous.Ticker === row.Ticker)?.PrecoAtual)
      .find((price) => Number.isFinite(price) && price > 0);
    return Number.isFinite(previousPrice)
      ? { ...row, PrecoAtual: previousPrice }
      : row;
  });

  return { ...history, [latestDate]: updatedLatestRows };
}
