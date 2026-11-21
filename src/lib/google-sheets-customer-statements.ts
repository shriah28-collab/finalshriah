import {wholesaleCustomerOption,invoicePaymentStatus,type WholesaleSnapshot} from './google-sheets-wholesale';
import {unallocatedPaymentAmount} from './customer-advances';
export const STATEMENTS_TITLE='Customer Statements';
export const STATEMENT_HEADERS=['Customer Name','Invoice Number','Invoice Date','Subtotal','Discount','VAT','Invoice Amount (Net Amount)','Allocated Paid Amount','Invoice Due Amount','Payment Status'];
export const ADVANCE_HEADERS=['Customer Name','Payment Date','Payment Reference / Receipt Number','Payment Amount','Allocated Amount','Available Advance Balance','Payment Method','Credit Type'];
export type StatementRow={key:string;option:string;values:(string|number)[]};
const serial=(date:string)=>{const value=Date.parse(`${date}T00:00:00Z`);if(!Number.isFinite(value))throw new Error(`Invalid customer statement date: ${date}`);return value/86400000+25569;};
export function statementInvoices(snapshot:WholesaleSnapshot):StatementRow[] {
 const rows=new Map<string,StatementRow>();
 for(const s of snapshot.invoices){if(s.is_deleted||s.status==='cancelled')continue;rows.set(s.id,{key:s.id,option:wholesaleCustomerOption(s.customer_id??`walk-in:${s.customer_name}`,s.customer_name),values:[s.customer_name,s.invoice_number,serial(s.txn_date),Number(s.subtotal),Number(s.discount),Number(s.tax),Number(s.total),Number(s.paid_amount),Number(s.due_amount),invoicePaymentStatus(Number(s.paid_amount),Number(s.due_amount))]});}
 return [...rows.values()];
}
export function statementAdvances(snapshot:WholesaleSnapshot):StatementRow[] {
 const rows=new Map<string,StatementRow>();
 for(const p of snapshot.payments??[]){if(p.kind!=='payment_in')continue;
 const type=p.method==='adjustment'||p.wh_expense_id?'Non-cash Adjustment':p.sale_id?'Legacy Linked Credit':['cash','bank','pos','card','other'].includes(p.method)?'Customer Advance':'Unclassified Customer Credit';
 rows.set(p.id,{key:p.id,option:wholesaleCustomerOption(p.customer_id,p.customer_name),values:[p.customer_name,serial(p.txn_date),p.id,Number(p.amount),Number(p.allocated_amount??0),unallocatedPaymentAmount(p),p.method,type]});}
 return [...rows.values()];
}
export function statementReconciliation(snapshot:WholesaleSnapshot) {
 const invoiceRows=statementInvoices(snapshot),advanceRows=statementAdvances(snapshot);
 const cents=(n:number)=>Math.round(n*100);
 for(const c of snapshot.customers){if(c.erp_current_due===undefined)continue;
  const invoices=snapshot.invoices.filter(s=>s.customer_id===c.id&&!s.is_deleted&&s.status!=='cancelled');
  const payments=(snapshot.payments??[]).filter(p=>p.customer_id===c.id&&p.kind==='payment_in');
  const due=cents(Number(c.opening_due??0))+invoices.reduce((n,s)=>n+cents(Number(s.due_amount)),0)-payments.reduce((n,p)=>n+cents(unallocatedPaymentAmount(p)),0);
  if(due!==cents(Number(c.erp_current_due)))throw new Error(`Customer ${c.id} statement does not reconcile with the ERP balance.`);
 }
 return {invoices:invoiceRows.length,payments:advanceRows.length,invoiceTotal:invoiceRows.reduce((n,r)=>n+Number(r.values[6]),0),invoicePaid:invoiceRows.reduce((n,r)=>n+Number(r.values[7]),0),invoiceDue:invoiceRows.reduce((n,r)=>n+Number(r.values[8]),0),advanceReceived:advanceRows.filter(r=>r.values[7]==='Customer Advance').reduce((n,r)=>n+Number(r.values[3]),0),availableAdvance:advanceRows.filter(r=>r.values[7]==='Customer Advance').reduce((n,r)=>n+Number(r.values[5]),0),otherCredits:advanceRows.filter(r=>r.values[7]!=='Customer Advance').reduce((n,r)=>n+Number(r.values[5]),0),erpDue:snapshot.customers.reduce((n,c)=>n+Number(c.erp_current_due??0),0)};
}
export function statementDelta(existing:(string|number)[][],rows:StatementRow[],width:number) {
 const desired=new Map(rows.map(r=>[r.key,[r.key,...r.values,r.option]])),seen=new Set<string>(),free:number[]=[],changes=new Map<number,(string|number)[]>();
 for(let i=1;i<existing.length;i++){const old=existing[i]??[],key=String(old[0]??''),next=desired.get(key);if(!next||seen.has(key)){free.push(i);if(old.some(v=>v!==''))changes.set(i,Array<string>(width).fill(''));}else{seen.add(key);if(next.some((v,c)=>String(v)!==String(old[c]??'')))changes.set(i,next);}}
 let end=Math.max(1,existing.length);for(const [key,values]of desired)if(!seen.has(key))changes.set(free.shift()??end++,values);
 return {changes:[...changes].map(([row,values])=>({row,values})),lastRow:end+16};
}
export function sheetColumn(index:number){let value=index+1,out='';while(value){out=String.fromCharCode(65+(value-1)%26)+out;value=Math.floor((value-1)/26);}return out;}
/** Both independent record blocks share customer/date controls; only invoices have a native filter. */
export function statementFilterFormula(startColumn:number,width:number,last:number,dateOffset:number) {
 const first=sheetColumn(startColumn),end=sheetColumn(startColumn+width-1),date=sheetColumn(startColumn+dateOffset),option=end;
 return `=LET(p,$H$5,lo,SWITCH(p,"Today",TODAY(),"Yesterday",TODAY()-1,"This Month",EOMONTH(TODAY(),-1)+1,"Last Month",EOMONTH(TODAY(),-2)+1,IF($B$6="",0,$B$6)),hi,SWITCH(p,"Today",TODAY(),"Yesterday",TODAY()-1,"This Month",EOMONTH(TODAY(),0),"Last Month",EOMONTH(TODAY(),-1),IF($H$6="",999999,$H$6)),IFERROR(FILTER($${first}$18:$${end}$${Math.max(18,last)},$${first}$18:$${first}$${Math.max(18,last)}<>"",(($B$5="All Customers")+($${option}$18:$${option}$${Math.max(18,last)}=$B$5))>0,$${date}$18:$${date}$${Math.max(18,last)}>=lo,$${date}$18:$${date}$${Math.max(18,last)}<=hi),HSTACK(${Array<string>(width).fill('""').join(',')})))`;
}
export function statementVisibleFormulas(count:number,filterStart:number,width:number,last:number,invoice:boolean) {
 return Array.from({length:Math.max(1,count)},(_,i)=>Array.from({length:invoice?12:9},(_,c)=>{
  if(invoice&&c===10)return '';
  const source=invoice&&c===11||!invoice&&c===8?0:c+1;
  return `=IFERROR(INDEX($${sheetColumn(filterStart)}$18:$${sheetColumn(filterStart+width-1)}$${Math.max(18,last)},${i+1},${source+1}),"")`;
 }));
}
