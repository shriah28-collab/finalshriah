import {describe,it,expect} from 'vitest';
import {wholesaleLedgerFormatting,type WholesaleConditionalRule} from './google-sheets-wholesale-format';

describe('Wholesale formatting mutation boundary',()=>{
 it('never writes financial values, formulas, filters, validation, merges or worksheet structure',()=>{
  const requests=wholesaleLedgerFormatting(897935945,1000);
  expect(requests.length).toBeGreaterThan(0);
  for(const request of requests){
   expect(Object.keys(request)).toHaveLength(1);
   expect(['repeatCell','updateDimensionProperties','updateBorders','updateConditionalFormatRule']).toContain(Object.keys(request)[0]);
   const repeat=request['repeatCell'] as {fields:string;cell:Record<string,unknown>}|undefined;
   if(repeat){expect(Object.keys(repeat.cell)).toEqual(['userEnteredFormat']);expect(repeat.fields.split(',').every(f=>f==='userEnteredFormat'||f.startsWith('userEnteredFormat.'))).toBe(true);}
   const dimension=request['updateDimensionProperties'] as {fields:string;properties:Record<string,unknown>}|undefined;
   if(dimension){expect(dimension.fields).toBe('pixelSize');expect(Object.keys(dimension.properties)).toEqual(['pixelSize']);}
  }
 });
 it('preserves conditional predicates and original rule ranges instead of replacing their behavior',()=>{
  const rules:WholesaleConditionalRule[]=[{ranges:[{sheetId:897935945,startRowIndex:17,endRowIndex:1000,startColumnIndex:0,endColumnIndex:8}],booleanRule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:'=$F18>0'}]},format:{}}}];
  const before=structuredClone(rules);
  const request=wholesaleLedgerFormatting(897935945,1000,rules).find(r=>r['updateConditionalFormatRule']);
  const update=request?.['updateConditionalFormatRule'] as {index:number;rule:WholesaleConditionalRule}|undefined;
  expect(update?.index).toBe(0);
  expect(update?.rule.booleanRule?.condition).toEqual(before[0]?.booleanRule?.condition);
  expect(update?.rule.ranges).toEqual(before[0]?.ranges);
  expect(rules).toEqual(before);
 });
 it('leaves custom conditional rules and all hidden accounting columns untouched',()=>{
  const rules:WholesaleConditionalRule[]=[{ranges:[{sheetId:897935945,startColumnIndex:0,endColumnIndex:8}],booleanRule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:'=$H18>500'}]},format:{}}}];
  const requests=wholesaleLedgerFormatting(897935945,1000,rules);
  expect(requests.some(r=>r['updateConditionalFormatRule'])).toBe(false);
  for(const request of requests){
   for(const key of ['repeatCell','updateBorders']){
    const payload=request[key] as {range:{sheetId:number;endColumnIndex:number}}|undefined;
    if(payload){expect(payload.range.sheetId).toBe(897935945);expect(payload.range.endColumnIndex).toBeLessThanOrEqual(8);}
   }
  }
 });
});