const base={attachment_url:null,is_deleted:false,shop_id:null,employee_id:null,created_at:"2026-12-28T10:00:00Z"};
const entries=[
 {...base,id:"a",txn_date:"2026-12-28",txn_type:"expense",category:"Food",amount:25,notes:"Coffee",shop_id:"shop"},
 {...base,id:"b",txn_date:"2026-12-26",txn_type:"income",category:"Salary",amount:500,notes:"Demo salary"},
 {...base,id:"c",txn_date:"2026-10-15",txn_type:"expense",category:"Transport",amount:125,notes:"পুরোনো ভ্রমণ",employee_id:"emp"},
 {...base,id:"d",txn_date:"2026-11-11",txn_type:"income",category:"Sales",amount:250,notes:"Old sale",shop_id:"shop"},
 {...base,id:"e",txn_date:"2026-10-01",txn_type:"expense",category:"Food",amount:125,notes:"DELETED_SECRET",is_deleted:true},
];
const tables:any={ahsan_account_entries:entries,ahsan_account_openings:[{month:"2026-12-01",amount:1000}],shops:[{id:"shop",name:"Demo Shop",is_deleted:false,status:"active"}],employees:[{id:"emp",name:"Demo Employee",is_deleted:false}],ahsan_account_categories:["Food","Transport","Salary","Sales"].map((name,i)=>({id:String(i),name,kind:i<2?"expense":"income",is_active:true}))};
export const fixture={failNext:false,aborts:0,pdf:null as any};
class Query {
 private rows:any[]; private signal?:AbortSignal; private error:any=null; private single=false;
 constructor(private table:string){this.rows=[...(tables[table]||[])];}
 select(){return this;} eq(k:string,v:any){this.rows=this.rows.filter(r=>r[k]===v);return this;} neq(k:string,v:any){this.rows=this.rows.filter(r=>r[k]!==v);return this;}
 gte(k:string,v:any){this.rows=this.rows.filter(r=>r[k]>=v);return this;} lte(k:string,v:any){this.rows=this.rows.filter(r=>r[k]<=v);return this;}
 order(){return this;} range(a:number,b:number){this.rows=this.rows.slice(a,b+1);return this;} maybeSingle(){this.single=true;return this;}
 abortSignal(s:AbortSignal){this.signal=s; if(fixture.failNext){fixture.failNext=false;this.error={message:"Simulated history failure"};}return this;}
 insert(){return this.block();} update(){return this.block();} upsert(){return this.block();} delete(){return this.block();} private block(){this.error={message:"Preview only: writes disabled"};return this;}
 then(resolve:any,reject:any){return new Promise(r=>setTimeout(r,this.signal?250:5)).then(()=>{if(this.signal?.aborted){fixture.aborts++;return {data:null,error:{message:"Aborted"}};}return {data:this.error?null:this.single?this.rows[0]||null:this.rows,error:this.error};}).then(resolve,reject);}
}
export const supabase={from:(table:string)=>new Query(table),storage:{from:()=>({upload:async()=>({error:{message:"Preview only"}}),getPublicUrl:()=>({data:{publicUrl:""}})})}};
export const useAuth=()=>({user:{id:"demo"}}); export const useWorkingDate=()=>({workingDate:"2026-12-28"}); export const useUserAccess=()=>({isAdmin:true});
export const showActionError=()=>{};
export const createFileRoute=()=> (options:any)=>({options});
export const exportAhsanAccountPdf=(args:any)=>{fixture.pdf=args; const e=new CustomEvent("preview-pdf",{detail:args});window.dispatchEvent(e);};
Object.assign(window,{__walletFixture:fixture});