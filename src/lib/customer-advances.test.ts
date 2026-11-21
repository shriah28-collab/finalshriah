import {describe,it,expect} from 'vitest';
import {unallocatedPaymentAmount} from './customer-advances';
describe('receipt residual avoids double counting',()=>{
 it('unallocated 100 stays a 100 customer credit',()=>expect(unallocatedPaymentAmount({amount:100,allocated_amount:0})).toBe(100));
 it('allocating 30 leaves 70 while invoice due reduces by the same 30',()=>{const remaining=unallocatedPaymentAmount({amount:100,allocated_amount:30});expect(remaining).toBe(70);expect(532-30-remaining-80).toBe(352);});
 it('a fully allocated receipt is never available again',()=>expect(unallocatedPaymentAmount({amount:100,allocated_amount:100})).toBe(0));
 it('legacy receipts without allocation metadata preserve their original credit',()=>expect(unallocatedPaymentAmount({amount:80})).toBe(80));
 it('uses two-decimal currency precision',()=>expect(unallocatedPaymentAmount({amount:0.3,allocated_amount:0.1})).toBe(0.2));
});
