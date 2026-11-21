import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/use-auth';
import {useConfirm} from '@/hooks/use-confirm';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';
import {Badge} from '@/components/ui/badge';
import {Wallet,Undo2,Pencil,Trash2,Loader2} from 'lucide-react';
import {toast} from 'sonner';
import {showActionError} from '@/lib/permission-warning';
import {unallocatedPaymentAmount,refreshCustomerAccounting} from '@/lib/customer-advances';
export function CustomerAdvancesDialog({open,onOpenChange,customer}:{open:boolean;onOpenChange:(v:boolean)=>void;customer:{id:string;name:string}|null}) {
 const {user}=useAuth(),qc=useQueryClient(),confirm=useConfirm();
 const [receipt,setReceipt]=useState(''),[invoice,setInvoice]=useState(''),[amount,setAmount]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const [editing,setEditing]=useState<string|null>(null),[editAmount,setEditAmount]=useState(''),[editDate,setEditDate]=useState(''),[editNote,setEditNote]=useState('');
 const request=useRef<string|null>(null);
 const query=useQuery({queryKey:['customer-advances',user?.id,customer?.id],enabled:open&&!!customer&&!!user,queryFn:async()=>{
  if(!customer)throw new Error('Select a customer');
  const [p,s,a]=await Promise.all([supabase.from('pos_payments').select('*').eq('customer_id',customer.id).eq('kind','payment_in').order('created_at',{ascending:false}),supabase.from('shop_sales').select('id,invoice_number,total,paid_amount,due_amount,is_deleted,status').eq('customer_id',customer.id).eq('is_deleted',false).neq('status','cancelled'),supabase.from('pos_payment_allocations').select('*').eq('customer_id',customer.id).order('created_at',{ascending:false})]);
  for(const r of [p,s,a])if(r.error)throw r.error;
  return {payments:p.data??[],sales:s.data??[],allocations:a.data??[]};
 }});
 const receipts=(query.data?.payments??[]).filter(p=>!p.sale_id&&!p.wh_expense_id&&['cash','bank','pos','card','other'].includes(p.method));
 const selected=receipts.find(p=>p.id===receipt),selectedInvoice=query.data?.sales.find(s=>s.id===invoice);
 const run=async(fn:()=>Promise<void>,message:string)=>{setBusy(true);try{await fn();refreshCustomerAccounting(qc);await query.refetch();toast.success(message);}catch(e){showActionError(e);}finally{setBusy(false);}};
 const submit=()=>run(async()=>{
  if(!selected||!selectedInvoice)throw new Error('Select a receipt and invoice');
  request.current??=crypto.randomUUID();
  const {error}=await supabase.rpc('pos_allocate_advance',{_payment:selected.id,_sale:selectedInvoice.id,_amount:Number(amount),_request:request.current,_note:note});
  if(error)throw error;request.current=null;setAmount('');setNote('');
 },'Advance allocated; customer balance unchanged');
 const available=receipts.reduce((n,p)=>n+unallocatedPaymentAmount(p),0);
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle className="flex items-center gap-2"><Wallet className="h-5 w-5 text-success"/>{customer?.name??'Customer'} · Advances</DialogTitle></DialogHeader>
  {query.isPending?<p role="status" className="flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Loading receipts…</p>:query.isError?<p role="alert" className="text-destructive">{query.error.message}</p>:<>
  <div className="flex justify-between border-y border-border py-3"><span className="text-sm">Available advance</span><strong>SAR {available.toFixed(2)}</strong></div>
  <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void submit();}}>
   <div className="space-y-1"><Label>Receipt</Label><Select value={receipt} onValueChange={v=>{setReceipt(v);request.current=null;}}><SelectTrigger aria-label="Advance receipt"><SelectValue placeholder="Select receipt"/></SelectTrigger><SelectContent>{receipts.filter(p=>unallocatedPaymentAmount(p)>0).map(p=><SelectItem key={p.id} value={p.id}>{p.id.slice(0,8).toUpperCase()} · SAR {unallocatedPaymentAmount(p).toFixed(2)}</SelectItem>)}</SelectContent></Select></div>
   <div className="space-y-1"><Label>Invoice</Label><Select value={invoice} onValueChange={v=>{setInvoice(v);request.current=null;}}><SelectTrigger aria-label="Advance invoice"><SelectValue placeholder="Select invoice"/></SelectTrigger><SelectContent>{query.data?.sales.filter(s=>Number(s.due_amount)>0).map(s=><SelectItem key={s.id} value={s.id}>#{s.invoice_number} · Due SAR {Number(s.due_amount).toFixed(2)}</SelectItem>)}</SelectContent></Select></div>
   <div className="space-y-1"><Label htmlFor="advance-amount">Allocation amount</Label><Input id="advance-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={e=>{setAmount(e.target.value);request.current=null;}}/></div>
   <div className="space-y-1"><Label htmlFor="advance-reason">Reason</Label><Input id="advance-reason" required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></div>
   <Button type="submit" className="sm:col-span-2" disabled={busy||!selected||!selectedInvoice}>{busy&&<Loader2 className="h-4 w-4 animate-spin"/>}Allocate advance</Button>
  </form>
  <section className="space-y-2"><h3 className="text-sm font-semibold">Payment receipts</h3>{!receipts.length&&<p className="py-4 text-sm text-muted-foreground">No unallocated customer payment receipts.</p>}{receipts.map(p=><div key={p.id} className="border-b border-border py-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">{p.id.slice(0,8).toUpperCase()} · {p.txn_date} · {p.method}</p><p className="text-xs text-muted-foreground">Received {Number(p.amount).toFixed(2)} · Allocated {Number(p.allocated_amount).toFixed(2)} · Available {unallocatedPaymentAmount(p).toFixed(2)}</p></div><div className="flex gap-1"><Button size="icon" variant="ghost" aria-label={`Edit receipt ${p.id.slice(0,8)}`} disabled={busy} onClick={()=>{setEditing(p.id);setEditAmount(String(p.amount));setEditDate(p.txn_date);setEditNote(p.notes??'');}}><Pencil className="h-4 w-4"/></Button><Button size="icon" variant="ghost" aria-label={`Delete receipt ${p.id.slice(0,8)}`} disabled={busy||Number(p.allocated_amount)>0} onClick={async()=>{if(await confirm({title:'Delete payment receipt?',description:'Remove this customer payment and recalculate the customer balance. Allocation history remains retained.',confirmText:'Delete',tone:'warning'}))void run(async()=>{const r=await supabase.from('pos_payments').delete().eq('id',p.id);if(r.error)throw r.error;},'Receipt deleted');}}><Trash2 className="h-4 w-4 text-destructive"/></Button></div></div>
   {editing===p.id&&<div className="mt-3 grid gap-2 sm:grid-cols-2"><div><Label htmlFor="receipt-edit-amount">Receipt amount</Label><Input id="receipt-edit-amount" type="number" min={p.allocated_amount||0.01} step="0.01" value={editAmount} onChange={e=>setEditAmount(e.target.value)}/></div><div><Label htmlFor="receipt-edit-date">Payment date</Label><Input id="receipt-edit-date" type="date" value={editDate} onChange={e=>setEditDate(e.target.value)}/></div><div className="sm:col-span-2"><Label htmlFor="receipt-edit-note">Receipt note</Label><Input id="receipt-edit-note" value={editNote} onChange={e=>setEditNote(e.target.value)}/></div><Button variant="outline" disabled={busy} onClick={()=>setEditing(null)}>Cancel</Button><Button disabled={busy} onClick={()=>void run(async()=>{if(Number(editAmount)<=0)throw new Error('Enter a positive receipt amount');const r=await supabase.from('pos_payments').update({amount:Number(editAmount),txn_date:editDate,notes:editNote}).eq('id',p.id);if(r.error)throw r.error;setEditing(null);},'Receipt updated')}>Save receipt</Button></div>}
  </div>)}</section>
  <section className="space-y-2"><h3 className="text-sm font-semibold">Allocation history</h3>{!query.data?.allocations.length&&<p className="py-3 text-sm text-muted-foreground">No advance allocations recorded.</p>}{query.data?.allocations.map(a=><div key={a.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-border py-3"><div className="min-w-0"><p className="text-sm">Invoice #{query.data?.sales.find(s=>s.id===a.sale_id)?.invoice_number??a.sale_id.slice(0,8)} · SAR {Number(a.amount).toFixed(2)}</p><p className="break-words text-xs text-muted-foreground">{a.note} · {new Date(a.created_at).toLocaleString()}</p>{a.reversed_at&&<p className="text-xs text-muted-foreground">{a.reversal_note}</p>}</div>{a.reversed_at?<Badge variant="secondary">Reversed</Badge>:<Button variant="outline" size="sm" disabled={busy} onClick={async()=>{if(await confirm({title:'Reverse advance allocation?',description:`Restore SAR ${Number(a.amount).toFixed(2)} to this receipt and the invoice due. Customer net balance stays unchanged.`,confirmText:'Reverse allocation',tone:'warning'}))void run(async()=>{const r=await supabase.rpc('pos_reverse_advance',{_allocation:a.id,_note:'Reversed by customer advance manager'});if(r.error)throw r.error;},'Allocation reversed');}}><Undo2 className="h-3 w-3"/>Reverse</Button>}</div>)}</section>
 </>}
 </DialogContent></Dialog>;
}
