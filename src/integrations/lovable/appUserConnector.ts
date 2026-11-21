/** Server only: imported dynamically inside authenticated handlers. */
function apiKey() { const key = process.env['LOVABLE_API_KEY']; if (!key) throw new Error('Google connection service is not configured.'); return key; }
export async function authorizeAppUserOAuth(params: { gatewayBaseUrl: string; connectorId: string; appUserId: string; clientAPIKey: string; returnUrl: string; credentialsConfiguration?: Record<string, unknown> }) {
  const response = await fetch(`${params.gatewayBaseUrl}/api/v1/app-users/oauth2/authorize`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json', 'X-Client-Api-Key': params.clientAPIKey }, body: JSON.stringify({ connector_id: params.connectorId, app_user_id: params.appUserId, return_url: params.returnUrl, credentials_configuration: params.credentialsConfiguration }) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Google consent failed (${response.status}): ${text}`);
  const data = JSON.parse(text) as { authorization_url?: string; session_id?: string };
  if (!data.authorization_url) throw new Error('Google consent did not return an authorization link.');
  return { authorizationUrl: data.authorization_url, sessionId: data.session_id ?? '' };
}
export async function exchangeAppUserOAuthCode(gatewayBaseUrl: string, code: string) {
  const response = await fetch(`${gatewayBaseUrl}/api/v1/app-users/oauth2/exchange`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  const text = await response.text();
  if (!response.ok) throw new Error(`Google connection completion failed (${response.status}).`);
  const data = JSON.parse(text) as { api_key?: string; connector_id?: string };
  if (!data.api_key || !data.connector_id) throw new Error('Google did not issue an offline connection.');
  return { connectionAPIKey: data.api_key, connectorId: data.connector_id };
}
export async function callAsAppUser(params: { gatewayBaseUrl: string; connectionAPIKey: string; connectorId: string; path: string; init?: RequestInit; requiredScopes?: string[] }) {
  const headers = new Headers(params.init?.headers);
  headers.set('Authorization', `Bearer ${apiKey()}`); headers.set('X-Connection-Api-Key', params.connectionAPIKey);
  if (params.requiredScopes?.length) headers.set('X-Lovable-Required-Scopes', params.requiredScopes.join(' '));
  return fetch(`${params.gatewayBaseUrl}/${params.connectorId}${params.path.startsWith('/') ? '' : '/'}${params.path}`, { ...params.init, headers });
}
export async function appUserReconnectRequired(response: Response) {
  if (response.status !== 401) return false;
  const body = await response.clone().json().catch(() => null) as { type?: string } | null;
  return typeof body?.type === 'string' && body.type.startsWith('credential_');
}
export async function disconnectAppUser(params: { gatewayBaseUrl: string; connectionAPIKey: string; connectorId: string }) {
  const response = await fetch(`${params.gatewayBaseUrl}/api/v1/app-users/connection`, { method: 'DELETE', headers: { Authorization: `Bearer ${apiKey()}`, 'X-Connection-Api-Key': params.connectionAPIKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ connector_id: params.connectorId }) });
  if (!response.ok) throw new Error(`Google disconnect failed (${response.status}).`);
}