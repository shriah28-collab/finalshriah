import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/google-sheets/return')({server:{handlers:{GET:async ({request}) => {
  const url = new URL(request.url);
  const success = url.searchParams.get('success')==='true';
  const result = {type:success ? 'appUserConnectorOAuthComplete' : 'appUserConnectorOAuthFailed',connectorId:url.searchParams.get('connector_id'),code:url.searchParams.get('code'),nonce:url.searchParams.get('nonce'),offlineAccess:url.searchParams.get('offline_access_allowed')};
  const nonce = crypto.randomUUID();
  const json = JSON.stringify(result).replace(/</g,'\\u003c');
  return new Response(`<!doctype html><html><head><title>Google Sheets connection — ShRiAh ERP</title></head><body><p>${success ? 'Google authorization completed. Return to Settings.' : 'Google authorization failed. Return to Settings and try again.'}</p><script nonce="${nonce}">if(window.opener&&window.opener!==window){window.opener.postMessage(${json},window.location.origin);window.close();}</script></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'`}});
}}}});