import { readDay, readHistory, saveDays } from './storage.js';
import { applyCurrentQuotes } from './current_quotes.js';
import {
  errorResponse,
  hasValidToken,
  isIsoDate,
  jsonResponse,
  optionsResponse,
  readJsonRequest,
  validatePayload,
} from './http.js';

export function OPTIONS() {
  return optionsResponse();
}

export async function GET(request) {
  try {
    const date = new URL(request.url).searchParams.get('date');
    if (date) {
      if (!isIsoDate(date)) {
        return jsonResponse(request, 400, { error: 'Use uma data no formato AAAA-MM-DD.' });
      }
      const rows = await readDay(date);
      if (!rows) return jsonResponse(request, 404, { error: `Não há cotações salvas para ${date}.` });
      return jsonResponse(request, 200, { [date]: rows });
    }

    const history = await readHistory();
    return jsonResponse(request, 200, await applyCurrentQuotes(history));
  } catch (error) {
    return errorResponse(request, error);
  }
}

export async function POST(request) {
  try {
    if (!process.env.API_TOKEN) {
      return jsonResponse(request, 503, { error: 'Defina API_TOKEN nas variáveis de ambiente da Vercel.' });
    }
    if (!hasValidToken(request)) {
      return jsonResponse(request, 401, { error: 'Token ausente ou inválido.' });
    }

    const payload = validatePayload(await readJsonRequest(request));
    const result = await saveDays(payload);
    return jsonResponse(request, 200, { ok: true, ...result });
  } catch (error) {
    return errorResponse(request, error);
  }
}
