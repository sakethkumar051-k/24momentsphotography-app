const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const file = require('node:path').join(__dirname, '../lib/disk-storage.ts');
const mod = { exports: {} };
if (fs.existsSync(file)) new Function('require','module','exports', ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(require,mod,mod.exports);
const disk = { id:'d1', name:'Archive', driveNumber:'1', capacityGb:100, physicalLocation:'Shelf' };
const folder = { id:'f1', diskId:'d1', folderPath:'Jobs/A', sizeGb:60, parentType:'booking', bookingId:'b1' };
test('folder sizes reject negatives, non-finite and excessive precision', () => {
  assert.equal(typeof mod.exports.folderSchema?.safeParse,'function');
  for (const sizeGb of [-1,NaN,Infinity,0.0001]) assert.equal(mod.exports.folderSchema.safeParse({...folder,sizeGb}).success,false);
  assert.equal(mod.exports.folderSchema.safeParse(folder).success,true);
});
test('target identifiers cannot escape their collection and functions require both IDs', () => {
  assert.equal(typeof mod.exports.folderSchema?.safeParse,'function');
  for (const change of [{bookingId:'a/b'},{parentType:'weddingEvent',weddingId:'w1'},{parentType:'unknown'}]) assert.equal(mod.exports.folderSchema.safeParse({...folder,...change}).success,false);
});
test('usage includes archived physical data, counts unknown legacy size, and never copies records', () => {
  assert.equal(typeof mod.exports.diskUsage,'function');
  assert.deepEqual(mod.exports.diskUsage(disk,[folder,{id:'old',diskName:'Archive',driveNumber:'1'},{...folder,id:'f2',sizeGb:10,archived:true}]),{usedGb:70,freeGb:30,unknownCount:1,folderCount:3});
});
test('same path on same disk is duplicate regardless of slash spelling/case; another disk is allowed', () => {
  assert.equal(typeof mod.exports.assertFolderFits,'function');
  assert.throws(()=>mod.exports.assertFolderFits({...folder,id:'new',folderPath:'jobs\\A/'},disk,[folder]),/already/i);
  assert.doesNotThrow(()=>mod.exports.assertFolderFits({...folder,id:'new',diskId:'d2'}, {...disk,id:'d2'},[folder]));
});
test('capacity prevents overfill and shrinking below usage but editing subtracts current size', () => {
  assert.equal(typeof mod.exports.assertFolderFits,'function');
  // Adding a folder explains the free space instead of the disk-shrink message.
  assert.throws(()=>mod.exports.assertFolderFits({...folder,id:'f2',folderPath:'B',sizeGb:41},disk,[folder]),/Not enough free space on this disk: 40 GB free, this folder is 41 GB/);
  assert.doesNotThrow(()=>mod.exports.assertFolderFits({...folder,sizeGb:100},disk,[folder]));
  assert.throws(()=>mod.exports.assertDiskFits({...disk,capacityGb:59},[folder]),/capacity/i);
});
test('legacy matching path must be edited in place instead of duplicated', () => {
  assert.equal(typeof mod.exports.assertFolderFits,'function');
  assert.throws(()=>mod.exports.assertFolderFits(folder,disk,[{id:'legacy',diskName:'Archive',driveNumber:'1',folderPath:'Jobs/A'}]),/already/i);
});
