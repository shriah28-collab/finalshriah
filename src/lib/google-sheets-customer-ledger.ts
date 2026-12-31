import {customerStatementLedger,type CustomerLedgerActivity,type LedgerReturn} from './customer-statement-ledger';
import {unallocatedPaymentAmount} from './customer-advances';
import {wholesaleCustomerOption,type WholesaleSnapshot} from './google-sheets-wholesale';
import {sheetColumn,type StatementRow} from './google-sheets-customer-statements';
export const LEDGER_MARKER='CUSTOMER STATEMENTS · ACTIVITY LEDGER v2';
export const LEDGER_HEADERS=['Customer Name','Date','Activity','Reference / Invoice Number','Description / Payment Details','Debit / Amount Added','Credit / Amount Received','Running Balance'];
export type AllocationEvidence={id:string;customer_id:string;payment_id:string;sale_id:string;amount:number;created_at:string;note:string;reversed_at:string|null;reversal_note:string|null};
export type LedgerSnapshot=WholesaleSnapshot & {allocations?:AllocationEvidence[];returns?:LedgerReturn[]};
const cents=(n:unknown)=>Math.round(Number(n??0)*100);
const daySerial=(ts:string,zone:string)=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ts));const part=(type:string)=>parts.find(p=>p.type===type)?.value;return Date.parse(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`)/86400000+25569;};

/** Compute chronological balances first, then sort newest-first. Date filters never recompute balances. */
export function customerLedgerReport(snapshot:LedgerSnapshot,timeZone='Asia/Riyadh') {
 const ledger:StatementRow[]=[];const summaries:(string|number)[][]=[];
 for(const c of snapshot.customers){
  const sales=snapshot.invoices.filter(s=>s.customer_id===c.id&&!s.is_deleted&&s.status!=='cancelled');
  const payments=(snapshot.payments??[]).filter(p=>p.customer_id===c.id);
  if(sales.some(s=>!s.created_at)||payments.some(p=>!p.created_at))throw new Error(`Customer ${c.id}: statement timestamps are missing; synchronization stopped.`);
  const rows=customerStatementLedger(Number(c.opening_due??0),sales.map(s=>({...s,created_at:s.created_at??''})),payments.map(p=>({...p,created_at:p.created_at??''})),snapshot.returns);
  const last=rows.at(-1)?.balance??Number(c.opening_due??0);
  if(c.erp_current_due===undefined||cents(last)!==cents(c.erp_current_due))throw new Error(`Customer ${c.id}: activity ledger does not match ERP Current Due; synchronization stopped.`);
  const paid=sales.reduce((n,s)=>n+cents(s.paid_amount),0)+payments.filter(p=>p.kind==='payment_in').reduce((n,p)=>n+cents(unallocatedPaymentAmount(p)),0);
  if(c.erp_total_paid!==undefined&&paid!==cents(c.erp_total_paid))throw new Error(`Customer ${c.id}: Total Paid differs from the ERP statement.`);
  const option=wholesaleCustomerOption(c.id,c.name);
  const moneyReceipts=payments.filter(p=>p.kind==='payment_in'&&!p.sale_id&&!p.wh_expense_id&&['cash','bank','pos','card','other'].includes(p.method));
  const activeAlloc=(snapshot.allocations??[]).filter(a=>a.customer_id===c.id&&!a.reversed_at).reduce((n,a)=>n+cents(a.amount),0);
  const received=(sales.reduce((n,s)=>n+cents(s.paid_amount),0)-activeAlloc+moneyReceipts.reduce((n,p)=>n+cents(p.amount),0))/100;
  const available=moneyReceipts.reduce((n,p)=>n+cents(unallocatedPaymentAmount(p)),0)/100;
  summaries.push([option,c.name,Number(c.opening_due??0),Number(c.erp_total_paid??paid/100),last,Number(c.erp_total_sales??sales.reduce((n,s)=>n+Number(s.total),0)),received,available,Math.max(0,last)]);
  const openingTs=new Date(Math.min(...rows.map(r=>Date.parse(r.ts)),Date.parse(c.created_at??'1970-01-01T00:00:00Z'))-1).toISOString();
  const activities:CustomerLedgerActivity[]=[{key:`opening:${c.id}`,ts:openingTs,date:'',label:'Opening Balance',reference:'',sub:'ERP base opening balance',debit:0,credit:0,balance:Number(c.opening_due??0)},...rows];
  // Allocation history is a transfer of previously received money. It is informational, with zero new debit/credit.
  for(const a of (snapshot.allocations??[]).filter(a=>a.customer_id===c.id)){
   const invoice=snapshot.invoices.find(s=>s.id===a.sale_id);
   for(const [key,ts,label,note]of [[`allocation:${a.id}`,a.created_at,'Advance Allocation',a.note],...(a.reversed_at?[[`allocation-reversal:${a.id}`,a.reversed_at,'Allocation Reversal',a.reversal_note??'']]:[])] as string[][]){
    if(!key||!ts||!label)continue;
    const balance=rows.filter(r=>r.ts<=ts).at(-1)?.balance??Number(c.opening_due??0);
    activities.push({key,ts,date:'',label,reference:String(invoice?.invoice_number??a.sale_id),sub:`SAR ${Number(a.amount).toFixed(2)} transferred; no new payment · ${note??''} · Receipt ${a.payment_id}`,debit:0,credit:0,balance});
   }
  }
  activities.reverse(); // ties match the newest-first ERP list exactly
  for(let i=0;i<activities.length;i++){
   const r=activities[i];if(!r)continue;
   const p=r.key.startsWith('payment:')?payments.find(p=>`payment:${p.id}`===r.key):undefined;
   const salePayment=r.label==='Sale payment';
   const description=p?`${r.sub}${moneyReceipts.some(x=>x.id===p.id)?` · Customer Advance: received ${Number(p.amount).toFixed(2)}, available ${unallocatedPaymentAmount(p).toFixed(2)}`:p.method==='adjustment'||p.wh_expense_id?' · Non-cash Adjustment':''}`:r.sub;
   ledger.push({key:r.key,option,values:[c.name,r.label==='Opening Balance'?0:daySerial(r.ts,timeZone),salePayment?'Payment In (Sale payment)':r.label,r.reference,description,r.debit,r.credit?r.credit*-1:0,r.balance,Date.parse(r.ts)/1000-i/10000]});
  }
 }
 // The final hidden field is only a deterministic chronological sort key, not a second balance calculation.
 ledger.sort((a,b)=>Number(b.values[8])-Number(a.values[8])||a.key.localeCompare(b.key));
 return {ledger,summaries};
}
/** Align presets with ERP Riyadh days without changing the spreadsheet timezone shared by Shop reports. */
export function ledgerTodayFormula(sheetTimeZone:string,now=new Date()) {
 const offset=new Intl.DateTimeFormat('en',{timeZone:sheetTimeZone,timeZoneName:'longOffset'}).formatToParts(now).find(p=>p.type==='timeZoneName')?.value??'GMT';
 const match=/GMT([+-])(\d{2}):(\d{2})/.exec(offset);
 const hours=match?(match[1]==='-'?-1:1)*(Number(match[2])+Number(match[3])/60):0;
 return `INT(NOW()+${(3-hours)/24})`;
}
export function ledgerFilterFormula(last:number,today='TODAY()'){
 const end=Math.max(18,last);
 return `=LET(p,$H$5,t,${today},lo,SWITCH(p,"Today",t,"Yesterday",t-1,"This Month",EOMONTH(t,-1)+1,"Last Month",EOMONTH(t,-2)+1,IF($B$6="",0,$B$6)),hi,SWITCH(p,"Today",t,"Yesterday",t-1,"This Month",EOMONTH(t,0),"Last Month",EOMONTH(t,-1),IF($H$6="",999999,$H$6)),IFERROR(SORT(FILTER($J$18:$T$${end},$J$18:$J$${end}<>"",(($B$5="All Customers")+($T$18:$T$${end}=$B$5))>0,$L$18:$L$${end}>=lo,$L$18:$L$${end}<=hi),10,FALSE),HSTACK(${Array<string>(11).fill('""').join(',')})))`;
}
export function ledgerVisibleFormulas(count:number,last:number){return Array.from({length:Math.max(1,count)},(_,r)=>Array.from({length:8},(_,c)=>c===1?`=IFERROR(LET(d,INDEX($V$18:$AF$${Math.max(18,last)},${r+1},3),IF(d=0,"",d)),"")`:`=IFERROR(INDEX($V$18:$AF$${Math.max(18,last)},${r+1},${c+2}),"")`));}
export function ledgerSummaryFormula(column:number,last:number){const letter=sheetColumn(33+column);return `=IF($B$5="All Customers",SUM(${letter}2:${letter}${Math.max(2,last)}),SUMIF(AH2:AH${Math.max(2,last)},$B$5,${letter}2:${letter}${Math.max(2,last)}))`;}
