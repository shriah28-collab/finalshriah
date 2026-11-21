/** Shared request contract; Sheets creation and link/ID selection need no Drive scope. */
export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

export function sheetsApiPath(path: string) {
  // The connector already forwards to sheets.googleapis.com; /sheets is not a provider prefix.
  const normalized = path.replace(/^\/sheets\/v4\//, '/v4/');
  if (!normalized.startsWith('/v4/spreadsheets')) throw new Error('Invalid Google Sheets API endpoint.');
  return normalized;
}

export function sheetsApiError(status: number, text: string, reconnect: boolean) {
  let body: { type?: string; message?: string; error?: { message?: string; status?: string } } = {};
  try { body = JSON.parse(text); } catch { /* HTML is never shown as an API error. */ }
  if (body.type === 'credential_scopes_stale') return `Google Sheets (${status}): permission to read and edit spreadsheets is missing. Reconnect Google Account and grant ${SHEETS_SCOPES[0]}.`;
  if (reconnect) return `Google Sheets (${status}): your Google authorization needs renewal. Reconnect Google Account.`;
  if (/SERVICE_DISABLED|has not been used|is disabled/i.test(text)) return `Google Sheets (${status}): enable Google Sheets API in the Google Cloud project that owns your OAuth client, then retry.`;
  const message = body.error?.message ?? body.message;
  if (message && !/<[^>]+>/.test(message)) return `Google Sheets (${status}): ${message.slice(0, 700)}`;
  return `Google Sheets (${status}): ${/^\s*</.test(text) ? 'the provider returned an HTML page instead of API data. Check the Sheets API endpoint.' : 'the provider returned an unexpected response.'}`;
}