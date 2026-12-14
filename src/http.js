export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function jsonResponse(request, status, body) {
  const origin = request?.headers.get('origin') || '*';
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      Vary: 'Origin',
    },
  });
}

export function optionsResponse() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    },
  });
}

export function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function readJsonRequest(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > 1024 * 1024) {
    throw new HttpError(413, 'O JSON excedeu o limite de 1 MB.');
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > 1024 * 1024) {
    throw new HttpError(413, 'O JSON excedeu o limite de 1 MB.');
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'O corpo da requisição não é um JSON válido.');
  }
}

export function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(400, 'O corpo precisa ser um objeto JSON com datas como chaves.');
  }

  const dates = Object.keys(payload);
  if (dates.length === 0) {
    throw new HttpError(400, 'O JSON não contém datas para gravar.');
  }

  const normalized = {};
  for (const date of dates) {
    if (!isIsoDate(date)) {
      throw new HttpError(400, `Data inválida: ${date}. Use AAAA-MM-DD.`);
    }

    const rows = payload[date];
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new HttpError(400, `A data ${date} precisa ter uma lista de cotações.`);
    }

    const seenTickers = new Set();
    normalized[date] = rows.map((row, index) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new HttpError(400, `Cotação ${index + 1} de ${date} precisa ser um objeto.`);
      }

      const ticker = typeof row.Ticker === 'string' ? row.Ticker.trim().toUpperCase() : '';
      const minimum = row.Minima;
      const maximum = row.Maxima;
      const currentPrice = row.PrecoAtual;
      if (!ticker || !Number.isFinite(minimum) || !Number.isFinite(maximum)) {
        throw new HttpError(400, `Cotação ${index + 1} de ${date} requer Ticker, Minima e Maxima válidos.`);
      }
      if (minimum <= 0 || maximum < minimum ||
          (currentPrice !== undefined && (!Number.isFinite(currentPrice) || currentPrice <= 0))) {
        throw new HttpError(400, `Valores de preço inválidos para ${ticker} em ${date}.`);
      }
      if (seenTickers.has(ticker)) {
        throw new HttpError(400, `Ticker duplicado em ${date}: ${ticker}.`);
      }
      seenTickers.add(ticker);

      const normalizedRow = { Ticker: ticker, Minima: minimum, Maxima: maximum };
      if (currentPrice !== undefined) normalizedRow.PrecoAtual = currentPrice;
      return normalizedRow;
    });
  }

  return normalized;
}

export function hasValidToken(request) {
  const expected = process.env.API_TOKEN || '';
  const authorization = request.headers.get('authorization') || '';
  const received = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!expected || !received || expected.length !== received.length) return false;

  // Compare all characters to avoid revealing token prefixes through timing.
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ received.charCodeAt(index);
  }
  return difference === 0;
}

export function errorResponse(request, error) {
  const status = error instanceof HttpError ? error.status : 500;
  if (status === 500) console.error(error);
  return jsonResponse(request, status, { error: error.message || 'Erro interno da API.' });
}
