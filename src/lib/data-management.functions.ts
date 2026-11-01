import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { validateDataScope } from './data-management';

export const previewModuleData = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ modules: z.array(z.string()).min(1).max(7) }).parse(input))
  .handler(async ({ context, data }) => {
    const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
    if (roles.error || !roles.data?.some(role => role.role === 'admin' || role.role === 'super_admin')) throw new Error('Administrator access required');
    const scopes = validateDataScope(data.modules);
    const modules = await Promise.all(scopes.map(async scope => {
      const records = await Promise.all(scope.tables.map(async table => {
        const result = await context.supabase.from(table).select('id', { count: 'exact', head: true });
        return { source: table, count: result.error ? null : result.count ?? 0 };
      }));
      return { key: scope.key, label: scope.label, reason: scope.reason, records, count: records.every(row => row.count !== null) ? records.reduce((total, row) => total + (row.count ?? 0), 0) : null };
    }));
    // Count reads are non-destructive. This endpoint cannot execute deletion.
    return { checkedAt: new Date().toISOString(), modules, recoveryVerified: false, executable: false, files: 'Not inventoried; file deletion is blocked', dependencies: 'Protected shared, financial, legal and historical dependencies block deletion' };
  });