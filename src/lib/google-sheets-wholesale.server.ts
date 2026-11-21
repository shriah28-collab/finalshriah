import { sheetsCall, SheetsError } from './google-sheets-sync.server';
import { WHOLESALE_SHEET_TITLE, WHOLESALE_HEADERS, wholesaleRows, wholesaleDelta, wholesaleCustomerOption, wholesaleFilterFormula, wholesaleVisibleFormulas, type WholesaleSnapshot } from './google-sheets-wholesale';
// Spreadsheet-only semantic formatting roles, independent of ERP appearance/accounting.
const color={ink:{red:.08,green:.15,blue:.18},brand:{red:.04,green:.4,blue:.34},paper:{red:1,green:1,blue:1},panel:{red:.91,green:.96,blue:.94},stripe:{red:.96,green:.98,blue:.99},border:{red:.78,green:.83,blue:.85}};
const range=(sheetId:number,startRowIndex:number,endRowIndex:number,startColumnIndex=0,endColumnIndex=12)=>({sheetId,startRowIndex,endRowIndex,startColumnIndex,endColumnIndex});
const value=(v:string|number)=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}});
const update=(sheetId:number,rowIndex:number,columnIndex:number,rows:(string|number)[][])=>({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:rows.map(r=>({values:r.map(value)})),fields:'userEnteredValue'}});
type Sheet={properties:{sheetId:number;title:string;gridProperties:{rowCount:number;columnCount:number}};developerMetadata?:{metadataKey:string;metadataValue:string}[];basicFilter?:Record<string,unknown>};
export async function writeWholesaleSummary(user:string,id:string,snapshot:WholesaleSnapshot) {
 const metadata=await sheetsCall(user,`/v4/spreadsheets/${id}?fields=sheets(properties,developerMetadata,basicFilter)`);
 const sheets=(metadata['sheets']??[]) as Sheet[];
 let sheet=sheets.find(s=>s.developerMetadata?.some(m=>m.metadataKey==='shriah_wholesale_summary_v1'&&m.metadataValue===user));
 let fresh=false;
 if(!sheet){
  if(sheets.some(s=>s.properties.title===WHOLESALE_SHEET_TITLE))throw new SheetsError('An unowned Wholesale Invoice Summary already exists. Rename it before enabling this export; existing data was not overwritten.',400);
  const ids=new Set(sheets.map(s=>s.properties.sheetId));let sid=Math.floor(Math.random()*2000000000);while(ids.has(sid))sid=Math.floor(Math.random()*2000000000);
  await sheetsCall(user,`/v4/spreadsheets/${id}:batchUpdate`,{requests:[{addSheet:{properties:{sheetId:sid,title:WHOLESALE_SHEET_TITLE,gridProperties:{rowCount:1000,columnCount:44}}}},{createDeveloperMetadata:{developerMetadata:{metadataKey:'shriah_wholesale_summary_v1',metadataValue:user,visibility:'DOCUMENT',location:{sheetId:sid}}}}]});
  sheet={properties:{sheetId:sid,title:WHOLESALE_SHEET_TITLE,gridProperties:{rowCount:1000,columnCount:44}}};fresh=true;
 }
 if(sheet.properties.title!==WHOLESALE_SHEET_TITLE)throw new SheetsError('Restore the owned worksheet name to Wholesale Invoice Summary before retrying.',400);
 const sid=sheet.properties.sheetId,rows=wholesaleRows(snapshot),path=`/v4/spreadsheets/${id}`,q=`'${WHOLESALE_SHEET_TITLE}'`;
 const read=await sheetsCall(user,`${path}/values:batchGet?ranges=${q}!N8:AA&ranges=${q}!A2&valueRenderOption=UNFORMATTED_VALUE`);
 const ranges=(read['valueRanges']??[]) as {values?:(string|number)[][]}[];
 const delta=wholesaleDelta(ranges[0]?.values??[],rows);
 fresh=fresh||ranges[1]?.values?.[0]?.[0]!=='WHOLESALE INVOICE SUMMARY';
 const options=['All Customers',...new Set([...snapshot.customers.map(c=>wholesaleCustomerOption(c.id,c.name)),...rows.map(r=>r.option)])];
 const needed=Math.max(delta.endRow+2,rows.length+10,options.length+1),height=sheet.properties.gridProperties.rowCount;
 const requests:Record<string,unknown>[]=[];
 if(needed>height)requests.push({appendDimension:{sheetId:sid,dimension:'ROWS',length:needed-height+100}});
 if(sheet.properties.gridProperties.columnCount<44)requests.push({appendDimension:{sheetId:sid,dimension:'COLUMNS',length:44-sheet.properties.gridProperties.columnCount}});
 if(fresh){
  requests.push(update(sid,0,0,[['SHRIAH GROUP'],['WHOLESALE INVOICE SUMMARY']]),update(sid,3,0,[['REPORT FILTERS']]),update(sid,4,0,[['CUSTOMER','All Customers','','','','','DATE PRESET','Custom Date Range']]),update(sid,5,0,[['START DATE','','','','','','END DATE','']]));
  for(const [r,c,e] of [[0,0,12],[1,0,12],[2,0,12],[3,0,12],[4,1,5],[4,7,11],[5,1,5],[5,7,11]] as const)requests.push({mergeCells:{range:range(sid,r,r+1,c,e),mergeType:'MERGE_ALL'}});
  requests.push({updateSheetProperties:{properties:{sheetId:sid,gridProperties:{frozenRowCount:8,hideGridlines:true}},fields:'gridProperties.frozenRowCount,gridProperties.hideGridlines'}},{repeatCell:{range:{sheetId:sid},cell:{userEnteredFormat:{textFormat:{fontFamily:'Arial',fontSize:10,foregroundColor:color.ink},verticalAlignment:'MIDDLE'}},fields:'userEnteredFormat'}});
  for(const [start,end,width] of [[0,1,145],[1,2,220],[2,3,120],[3,9,125],[9,12,160]] as const)requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:start,endIndex:end},properties:{pixelSize:width},fields:'pixelSize'}});
  requests.push({repeatCell:{range:range(sid,0,2),cell:{userEnteredFormat:{backgroundColor:color.brand,textFormat:{foregroundColor:color.paper,fontSize:16,bold:true}}},fields:'userEnteredFormat'}},{repeatCell:{range:range(sid,3,6),cell:{userEnteredFormat:{backgroundColor:color.panel,wrapStrategy:'WRAP'}},fields:'userEnteredFormat.backgroundColor,userEnteredFormat.wrapStrategy'}},{updateDimensionProperties:{range:{sheetId:sid,dimension:'ROWS',startIndex:0,endIndex:8},properties:{pixelSize:34},fields:'pixelSize'}});
  for(const [r,c] of [[4,1],[4,7],[5,1],[5,7]] as const)requests.push({repeatCell:{range:range(sid,r,r+1,c,c+4),cell:{userEnteredFormat:{backgroundColor:color.paper}},fields:'userEnteredFormat.backgroundColor'}},{updateBorders:{range:range(sid,r,r+1,c,c+4),top:{style:'SOLID',color:color.border},bottom:{style:'SOLID',color:color.border},left:{style:'SOLID',color:color.border},right:{style:'SOLID',color:color.border}}});
  requests.push({addConditionalFormatRule:{index:0,rule:{ranges:[{sheetId:sid,startRowIndex:8,endColumnIndex:12}],booleanRule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:'=AND($A9<>"",ISEVEN(ROW()))'}]},format:{backgroundColor:color.stripe}}}}});
 }
 // All helper storage is hidden inside this one new worksheet; Shop worksheets are never referenced or written.
 requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:12,endIndex:44},properties:{hiddenByUser:true},fields:'hiddenByUser'}});
 requests.push(update(sid,7,13,[['erp_invoice_id',...WHOLESALE_HEADERS,'customer_option']]),...delta.changes.map(d=>update(sid,d.row+7,13,[d.values])));
 requests.push({updateCells:{range:{sheetId:sid,startRowIndex:0,startColumnIndex:43,endColumnIndex:44},fields:'userEnteredValue'}},update(sid,0,43,options.map(o=>[o])));
 requests.push({setDataValidation:{range:range(sid,4,5,1,2),rule:{condition:{type:'ONE_OF_RANGE',values:[{userEnteredValue:`=${q}!$AR$1:$AR$${options.length}`}]},strict:true,showCustomUi:true}}},{setDataValidation:{range:range(sid,4,5,7,8),rule:{condition:{type:'ONE_OF_LIST',values:['Today','Yesterday','This Month','Last Month','Custom Date Range'].map(userEnteredValue=>({userEnteredValue}))},strict:true,showCustomUi:true}}});
 for(const col of [1,7])requests.push({setDataValidation:{range:range(sid,5,6,col,col+1),rule:{condition:{type:'DATE_IS_VALID'},strict:true,showCustomUi:true}}},{repeatCell:{range:range(sid,5,6,col,col+4),cell:{userEnteredFormat:{numberFormat:{type:'DATE',pattern:'dd mmm yyyy'}}},fields:'userEnteredFormat.numberFormat'}});
 requests.push(
  {updateCells:{range:{sheetId:sid,startRowIndex:8,startColumnIndex:28,endColumnIndex:42},fields:'userEnteredValue'}},
  {updateCells:{start:{sheetId:sid,rowIndex:8,columnIndex:28},rows:[{values:[{userEnteredValue:{formulaValue:wholesaleFilterFormula(delta.endRow)}}]}],fields:'userEnteredValue'}}
 );
 requests.push({updateCells:{range:{sheetId:sid,startRowIndex:8,startColumnIndex:0,endColumnIndex:13},fields:'userEnteredValue'}},{updateCells:{start:{sheetId:sid,rowIndex:8,columnIndex:0},rows:wholesaleVisibleFormulas(rows.length,delta.endRow).map(r=>({values:r.map(formulaValue=>({userEnteredValue:{formulaValue}}))})),fields:'userEnteredValue'}});
 requests.push(update(sid,2,0,[[`Invoice summaries · SAR · Last synchronized: ${new Date().toISOString()}`]]),update(sid,7,0,[WHOLESALE_HEADERS]));
 const totals=WHOLESALE_HEADERS.map((_,c)=>c===0?value('Grand Total'):c>=3&&c<=8?{userEnteredValue:{formulaValue:`=SUBTOTAL(109,${String.fromCharCode(65+c)}9:${String.fromCharCode(65+c)}${Math.max(9,rows.length+8)})`}}:value(''));
 requests.push({updateCells:{start:{sheetId:sid,rowIndex:6,columnIndex:0},rows:[{values:totals}],fields:'userEnteredValue'}},{repeatCell:{range:range(sid,6,7),cell:{userEnteredFormat:{backgroundColor:color.panel,textFormat:{bold:true}}},fields:'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'}},{repeatCell:{range:range(sid,7,8),cell:{userEnteredFormat:{backgroundColor:color.ink,textFormat:{bold:true,foregroundColor:color.paper},wrapStrategy:'WRAP'}},fields:'userEnteredFormat'}});
 requests.push({repeatCell:{range:{sheetId:sid,startRowIndex:6,startColumnIndex:3,endColumnIndex:9},cell:{userEnteredFormat:{numberFormat:{type:'NUMBER',pattern:'#,##0.00;[Red]-#,##0.00'},horizontalAlignment:'RIGHT'}},fields:'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment'}},{repeatCell:{range:{sheetId:sid,startRowIndex:8,startColumnIndex:2,endColumnIndex:3},cell:{userEnteredFormat:{numberFormat:{type:'DATE',pattern:'dd mmm yyyy'}}},fields:'userEnteredFormat.numberFormat'}});
 const b={style:'SOLID',color:color.border};requests.push({updateBorders:{range:{sheetId:sid,startRowIndex:6,endColumnIndex:12},top:b,bottom:b,left:b,right:b,innerHorizontal:b,innerVertical:b}});
 // Preserve user-created native criteria and sort specs; controls operate in the independent hidden formula.
 requests.push({setBasicFilter:{filter:{...sheet.basicFilter,range:range(sid,7,Math.max(9,rows.length+8),0,13)}}});
 const sortSpecs = sheet.basicFilter?.['sortSpecs'];
 if (Array.isArray(sortSpecs) && sortSpecs.length && rows.length > 1) requests.push({sortRange:{range:range(sid,8,rows.length+8,0,13),sortSpecs}});
 await sheetsCall(user,`${path}:batchUpdate`,{requests});
 const result=await sheetsCall(user,`${path}/values:batchGet?ranges=${q}!N8:AA${delta.endRow}&ranges=${q}!A7:M${Math.max(9,rows.length+8)}&valueRenderOption=UNFORMATTED_VALUE`);
 const out=(result['valueRanges']??[]) as {values?:(string|number)[][]}[];
 const active=(out[0]?.values??[]).slice(1).filter(r=>r[0]);const byKey=new Map(active.map(r=>[String(r[0]),r]));
 if(active.length!==rows.length||byKey.size!==rows.length||rows.some(r=>r.values.some((v,c)=>String(v)!==String(byKey.get(r.key)?.[c+1]))))throw new SheetsError('Wholesale invoice Google readback does not match the ERP snapshot; retry required.',502);
 const visible=out[1]?.values??[];
 if(visible[0]?.[0]!=='Grand Total'||visible.some(r=>r.some(c=>typeof c==='string'&&/^#(REF!|VALUE!|ERROR!|N\/A|DIV\/0!)/.test(c))))throw new SheetsError('Wholesale customer/date/native filter formulas failed Google readback.',502);
 return {invoices:rows.length,changedInvoices:delta.changes.length,sheetId:sid,verified:true};
}
