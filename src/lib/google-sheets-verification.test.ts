import { describe, it, expect, vi, beforeEach } from 'vitest';
const gateway = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/lovable/appUserConnector', () => ({ callAsAppUser: gateway, appUserReconnectRequired: async () => false }));
vi.mock('./appUserConnections.server', () => ({ getConnectionKeyForUser: async () => 'test-only-handle' }));
import { verifySheetsWrite } from './google-sheets-sync.server';
describe('Sheets write verification gates', () => {
  beforeEach(() => { gateway.mockReset(); });
  it('requires a real write and matching readback before confirming verification', async () => {
    let marker: unknown;
    gateway.mockImplementation(async (params: { path: string; init?: RequestInit }) => {
      if (params.path.endsWith('/values:batchUpdate')) {
        const body = JSON.parse(String(params.init?.body)) as { data: { values: string[][] }[] };
        marker = body.data[0]?.values[1]?.[1];
        return Response.json({ totalUpdatedCells: 4 });
      }
      if (params.path.includes('/values/')) return Response.json({ values: [['header'], ['test', marker]] });
      return Response.json({ replies: [{ addSheet: { properties: { sheetId: 5 } } }] });
    });
    await expect(verifySheetsWrite('owner', 'spreadsheet')).resolves.toEqual({ read: true, write: true, readback: true });
    expect(gateway).toHaveBeenCalledTimes(4);
    expect(gateway.mock.calls[1]?.[0]).toMatchObject({ path: '/v4/spreadsheets/spreadsheet/values:batchUpdate', requiredScopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  });
  it('blocks verification when the written row does not read back', async () => {
    gateway.mockResolvedValueOnce(Response.json({ replies: [{ addSheet: { properties: { sheetId: 5 } } }] }))
      .mockResolvedValueOnce(Response.json({ totalUpdatedCells: 4 }))
      .mockResolvedValueOnce(Response.json({ values: [['header'], ['test', 'wrong']] }));
    await expect(verifySheetsWrite('owner', 'spreadsheet')).rejects.toThrow('Export remains blocked');
  });
  it('does not retry a rejected write or falsely confirm success', async () => {
    gateway.mockResolvedValueOnce(Response.json({ replies: [{ addSheet: { properties: { sheetId: 5 } } }] }))
      .mockResolvedValueOnce(Response.json({ error: { message: 'Permission denied' } }, { status: 403 }));
    await expect(verifySheetsWrite('owner', 'spreadsheet')).rejects.toThrow('Permission denied');
    expect(gateway).toHaveBeenCalledTimes(2);
  });
});