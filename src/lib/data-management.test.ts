import { describe, expect, it } from 'vitest';
import { evaluateDeletionReadiness, validateDataScope, DATA_SCOPES, type DeletionInspection } from './data-management';

const empty: DeletionInspection = { records: [], dependencies: [], triggers: [], schemaFingerprint: 'fixture-schema', checkedAt: '2026-11-21T09:57:00Z' };
const verified = { admin: true, protectedIdentity: false, inspection: empty, backupVerified: true, relationshipVerified: true, executorVerified: true };

describe('Module deletion safety', () => {
  it('never bypasses administrator authorization', () => {
    expect(evaluateDeletionReadiness({ ...verified, admin: false }).status).toBe('Permission Denied');
    expect(evaluateDeletionReadiness({ ...verified, admin: false }).executable).toBe(false);
  });
  it('requires genuine backup verification even when relationships pass', () => {
    expect(evaluateDeletionReadiness({ ...verified, backupVerified: false }).status).toBe('Backup Required');
  });
  it('requires isolated relationship verification', () => {
    expect(evaluateDeletionReadiness({ ...verified, relationshipVerified: false }).status).toBe('Relationship Verification Required');
  });
  it('does not mark ready without a secure certified executor', () => {
    expect(evaluateDeletionReadiness({ ...verified, executorVerified: false }).executable).toBe(false);
  });
  it('always protects shared shop identities', () => {
    expect(evaluateDeletionReadiness({ ...verified, protectedIdentity: true }).status).toBe('Dependency Conflict');
  });
  it('blocks existing related records outside the selected scope, including cascading children', () => {
    const inspection = { ...empty, dependencies: [{ constraint: 'child_fk', child: 'legal_history', childSchema: 'public', parent: 'shop_sales', definition: 'ON DELETE CASCADE', referencingRows: 2, outsideScope: true }] };
    expect(evaluateDeletionReadiness({ ...verified, inspection }).status).toBe('Dependency Conflict');
  });
  it('does not block an independent verified module because another module has a conflict', () => {
    const bad = evaluateDeletionReadiness({ ...verified, protectedIdentity: true });
    const good = evaluateDeletionReadiness(verified);
    expect(bad.executable).toBe(false);
    expect(good.status).toBe('Ready for Deletion');
  });
  it('combined scopes may contain their own related children without an external conflict', () => {
    const inspection = { ...empty, dependencies: [{ constraint: 'product_fk', child: 'price_compare_records', childSchema: 'public', parent: 'price_compare_products', definition: 'ON DELETE CASCADE', referencingRows: 3, outsideScope: false }] };
    expect(evaluateDeletionReadiness({ ...verified, inspection }).executable).toBe(true);
  });
  it('empty external relationships are not invented as data conflicts', () => {
    const inspection = { ...empty, dependencies: [{ constraint: 'empty_fk', child: 'external', childSchema: 'public', parent: 'price_compare_products', definition: 'RESTRICT', referencingRows: 0, outsideScope: true }] };
    expect(evaluateDeletionReadiness({ ...verified, inspection }).status).toBe('Ready for Deletion');
  });
  it('accepts one module, multiple modules and all mapped review modules', () => {
    expect(validateDataScope(['price-compare']).length).toBe(1);
    expect(validateDataScope(['price-compare', 'purchase-tax']).length).toBe(2);
    expect(validateDataScope(DATA_SCOPES.map(scope => scope.key)).length).toBe(7);
  });
  it('rejects duplicate scopes and client-supplied table or access-control names', () => {
    expect(() => validateDataScope(['price-compare', 'price-compare'])).toThrow();
    expect(() => validateDataScope(['user_roles'])).toThrow();
    expect(() => validateDataScope(['shops'])).toThrow();
  });
});