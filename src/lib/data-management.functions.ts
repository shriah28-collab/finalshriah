import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { validateDataScope, evaluateDeletionReadiness, type DeletionInspection } from './data-management';

export const previewModuleData = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ modules: z.array(z.string()).min(1).max(7) }).parse(input))
  .handler(async ({ context, data }) => {
    const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
    if (roles.error || !roles.data?.some(role => role.role === 'admin' || role.role === 'super_admin')) throw new Error('Administrator access required');
    const scopes = validateDataScope(data.modules);
    const inspect = async (tables: string[]) => {
      const result = await context.supabase.rpc('inspect_module_deletion_scope', { _tables: tables });
      if (result.error) throw new Error(`Live relationship inspection failed: ${result.error.message}`);
      // The RPC has an explicit, administrator-only DTO contract.
      return result.data as unknown as DeletionInspection;
    };
    const readiness = (inspection: DeletionInspection, protectedIdentity: boolean) => evaluateDeletionReadiness({
      admin: true, protectedIdentity, inspection,
      // These are missing capabilities, not a saved false/stale verification flag.
      // Never accept a client assertion, record preview, or backup timestamp as proof.
      backupVerified: false, relationshipVerified: false, executorVerified: false,
    });
    const modules = await Promise.all(scopes.map(async scope => {
      const inspection = await inspect([...scope.tables]);
      return { key: scope.key, label: scope.label, ...inspection, ...readiness(inspection, scope.key === 'shop-management'), count: inspection.records.reduce((total, row) => total + row.count, 0) };
    }));
    const combinedInspection = await inspect([...new Set(scopes.flatMap(scope => [...scope.tables]))]);
    return {
      checkedAt: new Date().toISOString(), modules,
      combined: { ...combinedInspection, ...readiness(combinedInspection, data.modules.includes('shop-management')), count: combinedInspection.records.reduce((total, row) => total + row.count, 0) },
      backup: { status: 'Not verified', lastVerifiedAt: null, inventory: 'Cloud snapshot timestamps must be checked in More → Database → Manage → Backups.', resolution: 'Export the full database from More → Database → Manage → Settings → Export data. Save storage files separately from More → Storage. Restore the export in a separate test environment and verify sign-in, relationships and files before certifying deletion.' },
      relationshipTests: 'No isolated restore/deletion verification workflow or persisted certification exists in the current backend. No successful verification can currently be recorded.',
      files: 'Private file ownership and recoverability have not been inventoried; no file deletion is permitted.',
    };
  });