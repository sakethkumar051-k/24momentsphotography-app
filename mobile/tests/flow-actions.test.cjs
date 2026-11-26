const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('./screen-harness.cjs');
const tick = () => new Promise(resolve => setImmediate(resolve));
function firestore() {
  const listeners=[];
  return {listeners, doc:(_,...parts)=>parts.join('/'),collection:(_,...parts)=>parts.join('/'),where:()=>{},orderBy:()=>{},query:ref=>ref,onSnapshot(ref,next,error){listeners.push({ref,next,error});return ()=>{};},getDocs:async()=>({empty:true,docs:[]})};
}
const delivery = () => ({id:'delivery',photoUrls:['a.jpg','b.jpg'],selectedPhotoUrls:[],videoUrls:[],released:true});
const snapshot = data => ({empty:false,docs:[{id:data.id,data:()=>data}]});
test('album selection survives a delivery snapshot while the customer is editing', async()=>{
  const db=firestore();let payload;
  const screen=screenHarness('../components/EventDeliveriesView.tsx',{'firebase/firestore':db,'../lib/callFn':{callFn:async(_,value)=>{payload=value;}}});
  screen.render({parentId:'w__e',weddingId:'w'});db.listeners[0].next(snapshot(delivery()));screen.render({parentId:'w__e',weddingId:'w'});
  screen.find(n=>n.type==='TouchableOpacity')[0].props.onPress();screen.render({parentId:'w__e',weddingId:'w'});
  screen.find(n=>typeof n.props?.onToggle==='function')[0].props.onToggle('b.jpg');screen.render({parentId:'w__e',weddingId:'w'});
  db.listeners[0].next(snapshot({...delivery(),notes:'Studio updated delivery'}));screen.render({parentId:'w__e',weddingId:'w'});
  const submit=screen.find(n=>n.type==='TouchableOpacity' && n.props?.disabled!==undefined).at(-1);
  await submit.props.onPress();
  assert.deepEqual(payload.selectedPhotoUrls,['b.jpg']);
});
test('booking listener failure shows recovery instead of an endless spinner',()=>{
  const db=firestore();
  const screen=screenHarness('../app/(customer)/booking/[id]/index.tsx',{'firebase/firestore':db,'../../../../hooks/useAuth':{useAuth:()=>({user:{uid:'c'}})}});
  screen.render();db.listeners.find(x=>x.ref==='bookings/booking').error(new Error('offline'));screen.render();
  assert.match(screen.text(),/could not load|couldn.t load/i);
  assert.equal(screen.find(n=>n.props?.title==='Try again').length,1);
});
test('crew event missing document shows an actionable unavailable screen',()=>{
  const db=firestore();
  const screen=screenHarness('../app/(photographer)/wedding-event/[weddingId]/[eventId]/index.tsx',{'firebase/firestore':db,'../../../../../hooks/useAuth':{useAuth:()=>({userDoc:{uid:'crew'}})},'@react-native-async-storage/async-storage':{getItem:async()=>null}});
  screen.render();db.listeners[0].next({exists:()=>false});screen.render();
  assert.match(screen.text(),/not found|unavailable/i);
  assert.equal(screen.find(n=>n.props?.title==='Go back').length,1);
});
test('booking quotation decisions include the version that was reviewed',async()=>{
  const calls=[]; const alert={alert:(_,__,buttons)=>buttons?.at(-1).onPress()};
  const screen=screenHarness('../app/(customer)/booking/[id]/index.tsx',{'firebase/firestore':firestore(),'../../../../lib/callFn':{callFn:async(name,payload)=>calls.push({name,payload})},'react-native':{StyleSheet:{create:x=>x},Dimensions:{get:()=>({width:390})},Platform:{OS:'ios'},TouchableOpacity:'TouchableOpacity',Alert:alert}},['QuotationBreakdown']);
  const props={booking:{id:'b',quotation:{version:7,status:'sent',totalAmount:90000,lineItems:[]}}};
  screen.render(props,'QuotationBreakdown');screen.find(n=>n.props?.title==='Accept this price')[0].props.onPress();await tick();
  screen.render(props,'QuotationBreakdown');screen.find(n=>n.type==='TouchableOpacity')[0].props.onPress();await tick();
  assert.equal(calls.length,2);for(const call of calls) assert.equal(call.payload.expectedVersion,7);
});
test('wedding quote change requests go through studio messaging and its notification flow',async()=>{
  const db=firestore();let call;
  const screen=screenHarness('../app/(customer)/wedding/[id]/index.tsx',{'firebase/firestore':db,'../../../../hooks/useAuth':{useAuth:()=>({user:{uid:'c'}})},'../../../../lib/callFn':{callFn:async(name,payload)=>{call={name,payload};}}});
  screen.render();db.listeners[0].next({exists:()=>true,id:'w',data:()=>({customerName:'Couple',brideName:'A',groomName:'B',status:'quotation_sent',advance:{status:'not_requested'},quotation:{status:'sent',version:1},weddingDate:{toDate:()=>new Date()}})});screen.render();
  const input=screen.find(n=>n.type==='TextInput')[0]; input.props.onChangeText('Please adjust the album');screen.render();
  const send=screen.find(n=>n.props?.onPress?.name==='sendChangeRequest')[0];await send.props.onPress();
  assert.deepEqual(call,{name:'sendStudioMessage',payload:{parentType:'wedding',parentId:'booking',text:'Please adjust the album'}});
});
test('crew booking listener failures have a retry action',()=>{
  const db=firestore();const screen=screenHarness('../app/(photographer)/job/[id].tsx',{'firebase/firestore':db,'../../../hooks/useAuth':{useAuth:()=>({userDoc:{uid:'crew'}})}});
  screen.render();db.listeners[0].error(new Error('offline'));screen.render();
  assert.match(screen.text(),/could not load|couldn.t load/i);assert.equal(screen.find(n=>n.props?.title==='Try again').length,1);
});
test('chat can retry its terminated snapshot listener after a load failure',()=>{
  const db=firestore();const screen=screenHarness('../components/StudioThreadScreen.tsx',{'firebase/firestore':db,'../hooks/useAuth':{useAuth:()=>({user:{uid:'c'},userDoc:{uid:'c'}})}});
  screen.render({parentType:'booking',parentId:'b'});db.listeners[0].error(new Error('offline'));screen.render({parentType:'booking',parentId:'b'});
  const retry=screen.find(n=>n.props?.title==='Try again')[0];assert.ok(retry,'chat needs a retry action');retry.props.onPress();screen.render({parentType:'booking',parentId:'b'});assert.equal(db.listeners.length,2);
});
test('chat preserves text typed while an earlier message is sending',async()=>{
  const db=firestore();let resolve;const screen=screenHarness('../components/StudioThreadScreen.tsx',{'firebase/firestore':db,'../hooks/useAuth':{useAuth:()=>({user:{uid:'c'},userDoc:{uid:'c'}})},'../lib/callFn':{callFn:()=>new Promise(r=>resolve=r)}});
  const props={parentType:'booking',parentId:'b'};screen.render(props);screen.find(n=>n.type==='TextInput')[0].props.onChangeText('First message');screen.render(props);
  const send=screen.find(n=>n.props?.onPress?.name==='send')[0];const pending=send.props.onPress();screen.render(props);
  screen.find(n=>n.type==='TextInput')[0].props.onChangeText('Second message');screen.render(props);resolve();await pending;screen.render(props);
  assert.equal(screen.find(n=>n.type==='TextInput')[0].props.value,'Second message');
});
test('crew profile history includes all assigned work capabilities',async()=>{
  const queries=[];let args;
  const screen=screenHarness('../app/(photographer)/profile.tsx',{'firebase/firestore':firestore(),'../../hooks/useAuth':{useAuth:()=>({user:{uid:'crew'},userDoc:{uid:'crew',role:'editor',capabilities:['photographer'],name:'Crew',email:'crew@example.test'}})},'expo-router':{useRouter:()=>({}),useFocusEffect:()=>{}},'@tanstack/react-query':{useQuery:options=>{queries.push(options);return{data:[],refetch(){}};}},'../../lib/crew-history':{fetchCrewHistory:async(...input)=>{args=input;return[];}},'../../lib/crew-profile':{crewRoleLabel:()=> 'Editor',formatCrewRating:()=> '—'}});
  screen.render();await queries[0].queryFn();assert.deepEqual(args,['crew','editor',['photographer']]);assert.ok(queries[0].queryKey.includes('photographer'));
});
test('date-change requests describe their required reason honestly',()=>{
  const db=firestore();const screen=screenHarness('../components/ChangeRequestCard.tsx',{'firebase/firestore':{...db,limit:()=>{}},'../hooks/useAuth':{useAuth:()=>({user:{uid:'c'}})}});
  screen.render({parentId:'b',parentType:'booking'});screen.find(n=>n.props?.accessibilityLabel==='Ask to change the date')[0].props.onPress();screen.render({parentId:'b',parentType:'booking'});
  assert.doesNotMatch(screen.text(),/Tell us why\s*\(optional\)/);
});
test('a wedding booking deep link opens the dedicated multi-function enquiry',()=>{
  let focus,route;
  const screen=screenHarness('../app/(customer)/book.tsx',{'../../lib/shoot-catalogue':{SHOOT_LABELS:{wedding:'Wedding',portrait:'Portrait'}},'../../hooks/useAuth':{useAuth:()=>({userDoc:{uid:'c'}})},'expo-router':{useRouter:()=>({replace:value=>{route=value;}}),useLocalSearchParams:()=>({serviceType:'wedding'}),useFocusEffect:fn=>{focus=fn;}}});
  screen.render();focus();assert.equal(route,'/(customer)/wedding-inquiry');
});
test('crew disk information shows a retry when its API request fails',async()=>{
  const screen=screenHarness('../app/(photographer)/assignments.tsx',{'firebase/firestore':firestore(),'../../lib/callFn':{callFn:async()=>{throw Error('offline');}}},['DiskInfo']);
  screen.render({parentId:'b'},'DiskInfo');await tick();screen.render({parentId:'b'},'DiskInfo');
  assert.match(screen.text(),/could not load|couldn.t load/i);assert.ok(screen.find(n=>n.props?.title==='Try again').length);
});
