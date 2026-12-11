import { jsonResponse, optionsResponse } from '../src/http.js';

export function OPTIONS() {
  return optionsResponse();
}

export function GET(request) {
  return jsonResponse(request, 200, { ok: true, service: 'fii-track-api' });
}
