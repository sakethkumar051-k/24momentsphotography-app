const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('./screen-harness.cjs');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const workflow={};
new Function('exports',ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../lib/workflow.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(workflow);
test('wedding hero labels an earlier time today as Today', () => {
  const RealDate=Date;
  const now=new RealDate(2026,9,31,22,0).getTime();
  global.Date=class extends RealDate { constructor(...args){super(...(args.length?args:[now]));} static now(){return now;} };
  try {
    const h=screenHarness('../app/(customer)/wedding/[id]/index.tsx',{'../../../../lib/workflow':workflow},['WeddingHero']);
    h.render({wedding:{brideName:'QA',groomName:'Sample',weddingDate:{toDate:()=>new Date(2026,9,31,9,0)}}},'WeddingHero');
    assert.match(h.text(),/Today/);
    assert.doesNotMatch(h.text(),/Past/);
  } finally {global.Date=RealDate;}
});
