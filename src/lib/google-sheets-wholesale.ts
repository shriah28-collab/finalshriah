/** Read-only presentation of authoritative Wholesale invoice summary fields. */
export const WHOLESALE_SHEET_TITLE = 'Wholesale Invoice Summary';
export const WHOLESALE_HEADERS = ['Invoice Number','Customer Name','Invoice Date','Subtotal','Discount','VAT','Net Amount','Paid Amount','Due Amount','Payment Method','Salesman Name','Payment Status'];
export type WholesaleInvoice = { id:string; invoice_number:number|string; customer_id:string|null; customer_name:string; txn_date:string; created_at?:string; subtotal:number; discount:number; tax:number; total:number; paid_amount:number; due_amount:number; payment_method:string; status:string; salesman_name:string; is_deleted?:boolean };
export type WholesalePayment = {id:string;customer_id:string;customer_name:string;amount:number;allocated_amount:number;method:string;txn_date:string;created_at?:string;notes?:string|null;kind:string;sale_id:string|null;wh_expense_id:string|null};
export type WholesaleSnapshot = { customers:{id:string;name:string;created_at?:string;opening_due?:number;erp_current_due?:number;erp_total_paid?:number;erp_total_sales?:number}[]; invoices:WholesaleInvoice[]; payments?:WholesalePayment[] };
export type WholesaleRow = { key:string; values:(string|number)[]; option:string };
export function invoicePaymentStatus(paid:number,due:number) { return due <= 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid'; }
export const wholesaleCustomerOption = (id:string,name:string) => `${name} · ${id}`;
export function wholesaleRows(snapshot:WholesaleSnapshot):WholesaleRow[] {
  const byId = new Map<string,WholesaleRow>();
  for (const s of snapshot.invoices) {
    if (s.is_deleted || s.status==='cancelled') continue;
    const day=Date.parse(`${s.txn_date}T00:00:00Z`);
    if (!Number.isFinite(day)) throw new Error(`Invalid Wholesale invoice date: ${s.txn_date}`);
    const paid=Number(s.paid_amount), due=Number(s.due_amount);
    // Do not allocate customer Payment In or add auto-generated sale_partial records.
    byId.set(s.id,{key:s.id,option:wholesaleCustomerOption(s.customer_id??`walk-in:${s.customer_name}`,s.customer_name),values:[s.invoice_number,s.customer_name,day/86400000+25569,Number(s.subtotal),Number(s.discount),Number(s.tax),Number(s.total),paid,due,s.payment_method,s.salesman_name,invoicePaymentStatus(paid,due)]});
  }
  return [...byId.values()];
}
export function wholesaleDelta(existing:(string|number)[][],rows:WholesaleRow[]) {
  const desired=new Map(rows.map(r=>[r.key,[r.key,...r.values,r.option]]));
  const seen=new Set<string>(),free:number[]=[],changes=new Map<number,(string|number)[]>();
  for(let i=1;i<existing.length;i++) {
    const old=existing[i]??[],key=String(old[0]??''),next=desired.get(key);
    if(!next||seen.has(key)){free.push(i);if(old.some(v=>v!==''))changes.set(i,Array<string>(14).fill(''));}
    else {seen.add(key);if(next.some((v,c)=>String(v)!==String(old[c]??'')))changes.set(i,next);}
  }
  let end=Math.max(1,existing.length);
  for(const [key,values] of desired)if(!seen.has(key))changes.set(free.shift()??end++,values);
  return {changes:[...changes].map(([row,values])=>({row,values})),endRow:Math.max(9,end+7)};
}
/** Hidden spill is separate from visible scalar formulas, so native sorting can move complete invoice rows. */
export function wholesaleFilterFormula(end:number) {
 const last=Math.max(9,end);
 return `=LET(p,$H$5,lo,SWITCH(p,"Today",TODAY(),"Yesterday",TODAY()-1,"This Month",EOMONTH(TODAY(),-1)+1,"Last Month",EOMONTH(TODAY(),-2)+1,IF($B$6="",0,$B$6)),hi,SWITCH(p,"Today",TODAY(),"Yesterday",TODAY()-1,"This Month",EOMONTH(TODAY(),0),"Last Month",EOMONTH(TODAY(),-1),IF($H$6="",999999,$H$6)),IFERROR(FILTER($N$9:$AA$${last},$N$9:$N$${last}<>"",(($B$5="All Customers")+($AA$9:$AA$${last}=$B$5))>0,$Q$9:$Q$${last}>=lo,$Q$9:$Q$${last}<=hi),HSTACK(${Array<string>(14).fill('""').join(',')})))`;
}
export function wholesaleVisibleFormulas(count:number,end:number) {
 return Array.from({length:Math.max(1,count)},(_,i)=>Array.from({length:13},(_,c)=>`=IFERROR(INDEX($${c===12?'AC':'AD'}$9:$${c===12?'AC':'AO'}$${Math.max(9,end)},${i+1},${c===12?1:c+1}),"")`));
}
