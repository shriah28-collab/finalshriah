import {sheetsCall,SheetsError} from './google-sheets-sync.server';
import {STATEMENTS_TITLE,statementDelta} from './google-sheets-customer-statements';
import {customerLedgerReport,LEDGER_MARKER,LEDGER_HEADERS,ledgerTodayFormula,ledgerFilterFormula,ledgerVisibleFormulas,ledgerSummaryFormula,type LedgerSnapshot} from './google-sheets-customer-ledger';
import {wholesaleLedgerFormatting,type WholesaleConditionalRule} from './google-sheets-wholesale-format';

const color={ink:{red:.08,green:.15,blue:.18},brand:{red:.04,green:.4,blue:.34},paper:{red:1,green:1,blue:1},panel:{red:.91,green:.96,blue:.94},stripe:{red:.96,green:.98,blue:.99},border:{red:.78,green:.83,blue:.85},credit:{red:.04,green:.46,blue:.28},debit:{red:.74,green:.13,blue:.2}};
const range=(sheetId:number,startRowIndex:number,endRowIndex:number,startColumnIndex=0,endColumnIndex=8)=>({sheetId,startRowIndex,endRowIndex,startColumnIndex,endColumnIndex});
const cell=(v:string|number)=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}});
const update=(sheetId:number,rowIndex:number,columnIndex:number,rows:(string|number)[][])=>({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:rows.map(r=>({values:r.map(cell)})),fields:'userEnteredValue'}});
const formula=(sheetId:number,rowIndex:number,columnIndex:number,text:string)=>({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:[{values:[{userEnteredValue:{formulaValue:text}}]}],fields:'userEnteredValue'}});
type Sheet={properties:{sheetId:number;title:string;gridProperties:{rowCount:number;columnCount:number}};developerMetadata?:{metadataKey:string;metadataValue:string}[];conditionalFormats?:WholesaleConditionalRule[]};
type Values={values?:(string|number)[][]};

/** Existing report, account, queue and sheet identity; no writes to the Shop report or ERP records. */
export async function writeWholesaleSummary(user:string,id:string,snapshot:LedgerSnapshot) {
 const path=`/v4/spreadsheets/${id}`;
 const metadata=await sheetsCall(user,`${path}?fields=properties.timeZone,sheets(properties,developerMetadata,conditionalFormats)`);
 const zone=String((metadata['properties'] as {timeZone?:string}|undefined)?.timeZone??'Asia/Riyadh');
 const report=customerLedgerReport(snapshot);
 const sheets=(metadata['sheets']??[])as Sheet[];
 let sheet=sheets.find(s=>s.developerMetadata?.some(m=>m.metadataKey==='shriah_wholesale_summary_v1'&&m.metadataValue===user));
 if(!sheet){
  if(sheets.some(s=>s.properties.title===STATEMENTS_TITLE||s.properties.title==='Wholesale Invoice Summary'))throw new SheetsError('An unowned customer report already exists. Existing worksheets were not overwritten.',400);
  const ids=new Set(sheets.map(s=>s.properties.sheetId));let sid=Math.floor(Math.random()*2000000000);while(ids.has(sid))sid=Math.floor(Math.random()*2000000000);
  await sheetsCall(user,`${path}:batchUpdate`,{requests:[{addSheet:{properties:{sheetId:sid,title:STATEMENTS_TITLE,gridProperties:{rowCount:1000,columnCount:77}}}},{createDeveloperMetadata:{developerMetadata:{metadataKey:'shriah_wholesale_summary_v1',metadataValue:user,visibility:'DOCUMENT',location:{sheetId:sid}}}}]});
  sheet={properties:{sheetId:sid,title:STATEMENTS_TITLE,gridProperties:{rowCount:1000,columnCount:77}}};
 }
 if(!['Wholesale Invoice Summary',STATEMENTS_TITLE].includes(sheet.properties.title))throw new SheetsError('The owned customer report was renamed unexpectedly. Restore its name before retrying.',400);
 const sid=sheet.properties.sheetId,oldq=`'${sheet.properties.title}'`,q=`'${STATEMENTS_TITLE}'`;
 const read=await sheetsCall(user,`${path}/values:batchGet?ranges=${oldq}!A2&ranges=${oldq}!B5&ranges=${oldq}!H5&ranges=${oldq}!B6&ranges=${oldq}!H6&ranges=${oldq}!J17:T&valueRenderOption=UNFORMATTED_VALUE`);
 const returned=(read['valueRanges']??[])as Values[];
 const fresh=returned[0]?.values?.[0]?.[0]!==LEDGER_MARKER;
 // Desired hidden schema: stable ID, eight visible values, chronological sort key, customer option.
 const delta=statementDelta(fresh?[]:returned[5]?.values??[],report.ledger,11);
 const options=['All Customers',...report.summaries.map(r=>String(r[0]))];
 const previousSelection=returned[1]?.values?.[0]?.[0];
 const selected=typeof previousSelection==='string'&&options.includes(previousSelection)?previousSelection:'All Customers';
 const needed=Math.max(40,delta.lastRow+5,report.ledger.length+20,options.length+1),last=Math.max(18,delta.lastRow),visibleLast=Math.max(18,report.ledger.length+17);
 const requests:Record<string,unknown>[]=[];
 if(needed>sheet.properties.gridProperties.rowCount)requests.push({appendDimension:{sheetId:sid,dimension:'ROWS',length:needed-sheet.properties.gridProperties.rowCount+100}});
 if(sheet.properties.gridProperties.columnCount<77)requests.push({appendDimension:{sheetId:sid,dimension:'COLUMNS',length:77-sheet.properties.gridProperties.columnCount}});
 if(sheet.properties.title!==STATEMENTS_TITLE)requests.push({updateSheetProperties:{properties:{sheetId:sid,title:STATEMENTS_TITLE},fields:'title'}});
 if(fresh){
  requests.push({clearBasicFilter:{sheetId:sid}},{unmergeCells:{range:{sheetId:sid}}},{updateCells:{range:{sheetId:sid},fields:'userEnteredValue,dataValidation'}},update(sid,0,0,[['SHRIAH GROUP'],[LEDGER_MARKER]]),update(sid,3,0,[['STATEMENT FILTERS']]),update(sid,4,0,[['CUSTOMER',typeof selected==='string'&&options.includes(selected)?selected:'All Customers','','','','','DATE PRESET',returned[2]?.values?.[0]?.[0]??'Custom Date Range']]),update(sid,5,0,[['START DATE',returned[3]?.values?.[0]?.[0]??'','','','','','END DATE',returned[4]?.values?.[0]?.[0]??'']]));
  for(const [r,c,e]of [[0,0,8],[1,0,8],[2,0,8],[3,0,8],[4,1,4],[5,1,4],[7,0,3],[7,3,6],[7,6,8],[8,0,3],[8,3,6],[8,6,8],[12,0,8],[13,0,8],[15,0,8]]as const)requests.push({mergeCells:{range:range(sid,r,r+1,c,e),mergeType:'MERGE_ALL'}});
  requests.push({repeatCell:{range:{sheetId:sid},cell:{userEnteredFormat:{textFormat:{fontFamily:'Arial',fontSize:10,foregroundColor:color.ink},verticalAlignment:'MIDDLE',wrapStrategy:'WRAP'}},fields:'userEnteredFormat'}},{updateSheetProperties:{properties:{sheetId:sid,gridProperties:{frozenRowCount:17,hideGridlines:true}},fields:'gridProperties.frozenRowCount,gridProperties.hideGridlines'}});
  for(let i=(sheet.conditionalFormats?.length??0)-1;i>=0;i--)requests.push({deleteConditionalFormatRule:{sheetId:sid,index:i}});
  for(const [condition,format]of [[ '=AND($A18<>"",ISEVEN(ROW()))',{backgroundColor:color.stripe}],['=$C18="Opening Balance"',{backgroundColor:color.panel,textFormat:{bold:true}}],['=$G18<0',{textFormat:{foregroundColor:color.credit}}],['=$F18>0',{textFormat:{foregroundColor:color.debit}}]] as const)requests.push({addConditionalFormatRule:{index:0,rule:{ranges:[{sheetId:sid,startRowIndex:17,startColumnIndex:0,endColumnIndex:8}],booleanRule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:condition}]},format}}}});
  requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:0,endIndex:77},properties:{hiddenByUser:false},fields:'hiddenByUser'}});
  for(const [index,pixelSize]of [220,130,195,185,360,160,165,190].entries())requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:index,endIndex:index+1},properties:{pixelSize},fields:'pixelSize'}});
  requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'ROWS',startIndex:0,endIndex:needed},properties:{pixelSize:36},fields:'pixelSize'}},{updateDimensionProperties:{range:{sheetId:sid,dimension:'ROWS',startIndex:8,endIndex:9},properties:{pixelSize:48},fields:'pixelSize'}},{updateDimensionProperties:{range:{sheetId:sid,dimension:'ROWS',startIndex:16,endIndex:17},properties:{pixelSize:56},fields:'pixelSize'}});
 }
 requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:8,endIndex:77},properties:{hiddenByUser:true},fields:'hiddenByUser'}});
 requests.push(update(sid,16,9,[['erp_activity_id',...LEDGER_HEADERS,'chronological_order','customer_option']]),...delta.changes.map(d=>update(sid,d.row+16,9,[d.values])));
 // Replace small summary/options blocks, not the full ledger or existing filter selections.
 requests.push({updateCells:{range:{sheetId:sid,startRowIndex:0,startColumnIndex:33,endColumnIndex:44},fields:'userEnteredValue'}},update(sid,0,33,[['customer_option','customer_name','opening','total_paid','current_due','total_sales','payments_received','available_advance','outstanding'],...report.summaries]),update(sid,0,43,options.map(o=>[o])));
 requests.push({setDataValidation:{range:range(sid,4,5,1,2),rule:{condition:{type:'ONE_OF_RANGE',values:[{userEnteredValue:`=${q}!$AR$1:$AR$${options.length}`}]},strict:true,showCustomUi:true}}},{setDataValidation:{range:range(sid,4,5,7,8),rule:{condition:{type:'ONE_OF_LIST',values:['Today','Yesterday','This Month','Last Month','Custom Date Range'].map(userEnteredValue=>({userEnteredValue}))},strict:true,showCustomUi:true}}});
 for(const col of [1,7])requests.push({setDataValidation:{range:range(sid,5,6,col,col+1),rule:{condition:{type:'DATE_IS_VALID'},strict:true,showCustomUi:true}}},{repeatCell:{range:range(sid,5,6,col,col+1),cell:{userEnteredFormat:{numberFormat:{type:'DATE',pattern:'dd mmm yyyy'}}},fields:'userEnteredFormat.numberFormat'}});
 if(previousSelection!==selected)requests.push(update(sid,4,1,[[selected]]));
 requests.push({updateCells:{range:{sheetId:sid,startRowIndex:17,startColumnIndex:21,endColumnIndex:32},fields:'userEnteredValue'}},formula(sid,17,21,ledgerFilterFormula(last,ledgerTodayFormula(zone))),{updateCells:{range:{sheetId:sid,startRowIndex:17,startColumnIndex:0,endColumnIndex:8},fields:'userEnteredValue'}},{updateCells:{start:{sheetId:sid,rowIndex:17,columnIndex:0},rows:ledgerVisibleFormulas(report.ledger.length,last).map(r=>({values:r.map(f=>({userEnteredValue:{formulaValue:f}}))})),fields:'userEnteredValue'}});
 requests.push(update(sid,2,0,[[`SAR · Last synchronized: ${new Date().toISOString()}`]]),update(sid,7,0,[['OPENING BALANCE','','','TOTAL PAID','','','CURRENT DUE']]),update(sid,9,0,[['Total Sales','','','Total Payments Received','','Available Advance']]),update(sid,11,0,[['ERP totals / Grand Total · All dates','','','','','','Outstanding Balance']]),update(sid,12,0,[['Chronological balances match ERP activity; newest transactions are displayed first. Allocation transfers never create a second payment.']]),update(sid,13,0,[['Date controls filter activity only. Opening, Total Paid, Current Due and Available Advance are the selected customer’s all-date ERP balances.']]),update(sid,14,0,[['FILTERED ACTIVITY TOTALS','','','','','Debit / Added','Credit / Received']]),update(sid,15,0,[['CUSTOMER ACTIVITY LEDGER · NEWEST FIRST']]),update(sid,16,0,[LEDGER_HEADERS]));
 const clast=report.summaries.length+1;
 for(const [r,c,source]of [[8,0,2],[8,3,3],[8,6,4],[10,0,5],[10,3,6],[10,6,7],[11,7,8]])requests.push(formula(sid,r,c,ledgerSummaryFormula(source,clast)));
 requests.push(formula(sid,14,5,`=SUBTOTAL(109,F18:F${visibleLast})`),formula(sid,14,6,`=SUBTOTAL(109,G18:G${visibleLast})`));
 for(const [start,end,bg,fg]of [[0,2,color.brand,color.paper],[3,6,color.panel,color.ink],[7,9,color.panel,color.ink],[15,17,color.ink,color.paper]]as const)requests.push({repeatCell:{range:range(sid,start,end),cell:{userEnteredFormat:{backgroundColor:bg,textFormat:{bold:true,foregroundColor:fg}}},fields:'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'}});
 requests.push({repeatCell:{range:range(sid,0,2),cell:{userEnteredFormat:{textFormat:{fontSize:16,bold:true,foregroundColor:color.paper}}},fields:'userEnteredFormat.textFormat'}},{repeatCell:{range:range(sid,8,9),cell:{userEnteredFormat:{textFormat:{fontSize:18,bold:true,foregroundColor:color.ink},numberFormat:{type:'NUMBER',pattern:'"SAR "#,##0.00;[Red]-"SAR "#,##0.00'}}},fields:'userEnteredFormat.textFormat,userEnteredFormat.numberFormat'}},{repeatCell:{range:{sheetId:sid,startRowIndex:17,startColumnIndex:1,endColumnIndex:2},cell:{userEnteredFormat:{numberFormat:{type:'DATE',pattern:'dd mmm yyyy'}}},fields:'userEnteredFormat.numberFormat'}});
 for(const [r,c,e,end]of [[17,5,7,needed],[17,7,8,needed],[10,0,8,11],[11,7,8,12],[14,5,7,15]])requests.push({repeatCell:{range:range(sid,r,end,c,e),cell:{userEnteredFormat:{numberFormat:{type:'NUMBER',pattern:'"SAR "#,##0.00;[Red]-"SAR "#,##0.00'},horizontalAlignment:'RIGHT'}},fields:'userEnteredFormat.numberFormat,userEnteredFormat.horizontalAlignment'}});
 requests.push({repeatCell:{range:range(sid,17,needed,5,6),cell:{userEnteredFormat:{textFormat:{foregroundColor:color.debit}}},fields:'userEnteredFormat.textFormat.foregroundColor'}},{repeatCell:{range:range(sid,17,needed,6,7),cell:{userEnteredFormat:{textFormat:{foregroundColor:color.credit},numberFormat:{type:'NUMBER',pattern:'"SAR "#,##0.00;-"SAR "#,##0.00'}}},fields:'userEnteredFormat.textFormat.foregroundColor,userEnteredFormat.numberFormat'}});
 const border={style:'SOLID',color:color.border};for(const [r,end]of [[7,9],[16,visibleLast]])requests.push({updateBorders:{range:range(sid,r,end),top:border,bottom:border,left:border,right:border,innerHorizontal:border,innerVertical:border}});
 // Native filter may hide rows; balances are already computed in chronological ERP order.
 requests.push({setBasicFilter:{filter:{range:range(sid,16,visibleLast)}}});
 const formattingRules:WholesaleConditionalRule[]=fresh?['=$F18>0','=$G18<0','=$C18="Opening Balance"','=AND($A18<>"",ISEVEN(ROW()))'].map(condition=>({ranges:[{sheetId:sid,startRowIndex:17,startColumnIndex:0,endColumnIndex:8}],booleanRule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:condition}]},format:{}}})):sheet.conditionalFormats??[];
 requests.push(...wholesaleLedgerFormatting(sid,Math.max(sheet.properties.gridProperties.rowCount,needed),formattingRules));
 await sheetsCall(user,`${path}:batchUpdate`,{requests});
 const result=await sheetsCall(user,`${path}/values:batchGet?ranges=${q}!J17:T${last}&ranges=${q}!A8:H${visibleLast}&ranges=${q}!V18:AF${last}&ranges=${q}!A18:H${visibleLast}&valueRenderOption=UNFORMATTED_VALUE`);
 const out=(result['valueRanges']??[])as Values[];
 const active=(out[0]?.values??[]).slice(1).filter(r=>r[0]),byKey=new Map(active.map(r=>[String(r[0]),r]));
 if(active.length!==report.ledger.length||byKey.size!==report.ledger.length||report.ledger.some(r=>[...r.values,r.option].some((v,c)=>String(v)!==String(byKey.get(r.key)?.[c+1]))))throw new SheetsError('Customer activity Google readback does not match the ERP snapshot; retry required.',502);
 if((out[1]?.values??[]).some(r=>r.some(c=>typeof c==='string'&&/^#(REF!|VALUE!|ERROR!|N\/A|DIV\/0!|NUM!)/.test(c))))throw new SheetsError('Customer ledger formulas failed Google readback.',502);
 const filtered=(out[2]?.values??[]).filter(r=>r[0]);
 for(let i=0;i<filtered.length;i++){const expected=filtered[i]?.slice(1,9)??[],shown=out[3]?.values?.[i]??[];if(expected.some((v,c)=>String(c===1&&v===0?'':v)!==String(shown[c]??'')))throw new SheetsError('Visible customer activity or running balance differs from ERP ledger.',502);}
 const summary=out[1]?.values??[];
 const selectedSummary=report.summaries.filter(r=>selected==='All Customers'||!selected||r[0]===selected);
 for(const [col,source]of [[0,2],[3,3],[6,4]]){const expected=selectedSummary.reduce((n,r)=>n+Math.round(Number(r[source])*100),0);if(Math.round(Number(summary[1]?.[col]??0)*100)!==expected)throw new SheetsError('Google statement summary differs from ERP opening, paid or current due.',502);}
 return {activities:report.ledger.length,customers:report.summaries.length,changedActivities:delta.changes.length,sheetId:sid,verified:true};
}
