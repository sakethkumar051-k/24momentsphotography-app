const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file,imports={}){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.resolve(__dirname,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText)(name=>{if(name in imports)return imports[name];throw Error(`Unexpected import ${name}`);},mod,mod.exports);return mod.exports;}
function notifications(storage,uid){
  const mutationOptions=[];const api=load('../hooks/useNotifications.ts',{
    '@tanstack/react-query':{useQuery:()=>({data:[]}),useQueryClient:()=>({invalidateQueries(){}}),useMutation:options=>{mutationOptions.push(options);return options;}},
    '@react-native-async-storage/async-storage':{getItem:async key=>{const v=storage.get(key)??null;await new Promise(r=>setImmediate(r));return v;},setItem:async(key,value)=>storage.set(key,value)},
    'firebase/firestore':{},'../constants':{ASYNC_STORAGE_KEYS:{notificationFlags:'flags',notifications:'queue'},MAX_NOTIFICATIONS:100},'../lib/firebase':{db:{}},'../lib/log':{log:{warn(){}}},'./useAuth':{useAuth:()=>({user:{uid}})},'../lib/notification-storage':notificationStorage,
  });
  return { ...api.useNotifications(), forAccount(next) { uid=next; return api.useNotifications(); } };
}
const notificationStorage=load('../lib/notification-storage.ts');
test('concurrent reads and dismissals both persist their notification flags',async()=>{
  const storage=new Map([['flags:crew',JSON.stringify({read:[],dismissed:[]})]]);const hook=notifications(storage,'crew');
  await Promise.all([hook.markRead.mutationFn('one'),hook.deleteNotification.mutationFn('two')]);
  const flags=JSON.parse(storage.get('flags:crew'));assert.ok(flags.read.includes('one'));assert.ok(flags.dismissed.includes('two'));
});
test('a new account does not inherit another account’s in-memory read flags',async()=>{
  const storage=new Map();const hook=notifications(storage,'first');await hook.markRead.mutationFn('private-id');
  // The actual hook module is reused when authentication changes.
  await hook.deleteNotification.mutationFn('dismissed');
  const flags=JSON.parse(storage.get('flags:first'));assert.deepEqual(flags.read,['private-id']);
  const second=hook.forAccount('second');await second.markRead.mutationFn('new-id');assert.deepEqual(JSON.parse(storage.get('flags:second')).read,['new-id']);
});
