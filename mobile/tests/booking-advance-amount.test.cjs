const test=require('node:test');
const assert=require('node:assert/strict');
const {screenHarness}=require('./screen-harness.cjs');
test('a requested advance passes its due amount into the visible next-step card',()=>{
 const listeners=[];
 const firestore={doc:(_,...p)=>p.join('/'),collection:(_,...p)=>p.join('/'),where(){},orderBy(){},query:r=>r,onSnapshot(ref,next){listeners.push({ref,next});return()=>{};},getDocs:async()=>({empty:true,docs:[]})};
 const h=screenHarness('../app/(customer)/booking/[id]/index.tsx',{'../../../../lib/serviceTypeLabel':{serviceTypeLabel:()=> 'Portrait'},'../../../../lib/shoot-catalogue':{requirementsSummary:()=> 'Photography × 1'},'firebase/firestore':firestore,'../../../../hooks/useAuth':{useAuth:()=>({user:{uid:'customer'}})},'../../../../lib/nextStep':{bookingDashboardUnlocked:()=>false,bookingNextStep:()=>({key:'advance_requested',tone:'gold',action:'pay_studio_cash',title:'Pay your advance',body:'Bring this amount to the studio.',amountPaise:150008})}});
 h.render();listeners.find(l=>l.ref==='bookings/booking').next({id:'booking',exists:()=>true,data:()=>({status:'confirmed',customerId:'customer',quotation:{status:'accepted',totalAmount:500025},advance:{status:'requested',amount:150008}})});h.render();
 assert.ok(h.find(n=>n.props?.amount==='₹1500.08').length,'the due amount must be visible before payment unlocks the dashboard');
});
test('next-step card renders the supplied amount as readable text',()=>{
 const h=screenHarness('../components/ui/NextStepHero.tsx');
 h.render({title:'Pay your advance',body:'Bring this amount to the studio.',amount:'₹1,500.08'});
 assert.match(h.text(),/₹1,500\.08/);
});
