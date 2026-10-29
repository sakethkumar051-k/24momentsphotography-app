// Fixture-only storage UI checks. All browser API writes are intercepted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { initializeApp: initializeAdmin, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase/app');
const { getAuth: clientAuth, signInWithCustomToken } = require('firebase/auth');
const { chromium } = require('playwright');
loadEnvConfig(path.resolve(__dirname, '..'));
const base = process.env.VERIFY_URL || 'http://localhost:3100';
const output = path.resolve(__dirname, '../../output/client-changes-2026-10-29');
(async () => {
  let browser;
  try {
    const admin = initializeAdmin({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') }) });
    const users = await getFirestore(admin).collection('users').where('role', '==', 'admin').limit(1).get();
    if (users.empty) throw new Error('No existing admin account available for read-only UI verification.');
    const token = await getAuth(admin).createCustomToken(users.docs[0].id);
    const client = initializeApp({ apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY, authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID });
    const credential = await signInWithCustomToken(clientAuth(client), token);
    const session = await getAuth(admin).createSessionCookie(await credential.user.getIdToken(), { expiresIn: 3600000 });
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{ name: 'firebase-token', value: session, url: base, httpOnly: true }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    fs.mkdirSync(output, {recursive:true});
    const member = {uid:'qa-photo',name:'QA Photographer',email:'qa@example.invalid',phone:'9876543210',role:'photographer',capabilities:[],isActive:true};
    const wedding = {id:'qa-w',customerName:'QA Couple',brideName:'QA Bride',groomName:'QA Groom',status:'active',weddingDate:'2027-01-15T10:00:00.000Z',primaryLocation:'Test venue',quotation:{status:'accepted',totalAmount:100000,notes:'Fixture only',version:1,lineItems:[{label:'Wedding photography',amount:90000},{label:'Travel',amount:10000}]},advance:{status:'paid',amount:20000,paidAmount:20000},deliverables:{photos:true,videos:false,album:false,droneShots:false,cinematicFilm:false,cameras:1}};
    const snapshot = {costs:[{id:'qa-cost',kind:'freelance',description:'QA wedding coverage',parentType:'wedding',parentId:'qa-w',personName:'QA Freelancer',amountPaise:40000,payments:[{id:'paid',amountPaise:10000,note:'Fixture',paidAt:'2026-10-01T10:00:00Z'}]}],bookings:[],weddings:[wedding],members:[member],installments:[],attendance:[{id:member.uid,name:member.name,clockedInAt:'2026-10-29T08:00:00Z',shifts:[{id:'shift',clockedInAt:'2026-10-29T08:00:00Z'}]}],leaves:[{id:'qa-leave',name:member.name,start:'2026-11-01',end:'2026-11-02',reason:'Family function',status:'pending'}]};
    const posts=[];
    let failNext=true;
    await page.route('**/api/**',route=>route.request().method()==='GET'?route.continue():route.fulfill({status:405,json:{error:'Write blocked by fixture verification'}}));
    await page.route('**/api/admin/dashboard-snapshot',route=>route.fulfill({json:{bookings:[],weddings:[wedding],installments:[],events:[]}}));
    await page.route('**/api/admin/crew',route=>route.request().method()==='GET'?route.fulfill({json:{members:[member]}}):route.fulfill({status:409,json:{error:'Fixture edit failure'}}));
    await page.route('**/api/admin/studio-operations',route=>{
      if(route.request().method()==='GET')return route.fulfill({json:snapshot});
      posts.push(route.request().postDataJSON());
      if(failNext){failNext=false;return route.fulfill({status:409,json:{error:'Fixture save conflict; retry'}});}
      return route.fulfill({json:{success:true}});
    });
    const results=[];
    async function bounds(label,width){
      const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:window.innerWidth}));
      assert.ok(size.scroll<=size.width+1,`${label} overflows at ${width}: ${JSON.stringify(size)}`);
      results.push({label,width,...size});
    }
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:width<500?844:1000});
      await page.goto(base+'/operations?parentType=wedding&parentId=qa-w',{waitUntil:'domcontentloaded'});
      await page.getByText('Estimated profit',{exact:true}).waitFor();
      await bounds('operations',width);
      await page.screenshot({path:path.join(output,`${width}-operations.png`),fullPage:true});
      await page.getByRole('button',{name:'Attendance & leave',exact:true}).click();
      await page.getByRole('heading',{name:/Attendance/i}).waitFor();
      await bounds('attendance',width);
      await page.screenshot({path:path.join(output,`${width}-attendance.png`),fullPage:true});
      await page.goto(base+'/photographers',{waitUntil:'domcontentloaded'});
      await page.getByRole('button',{name:'Edit QA Photographer',exact:true}).click();
      const dialog=page.getByRole('dialog',{name:'Edit team member'});
      await dialog.waitFor();
      await bounds('crew-editor',width);
      const db=await dialog.boundingBox();assert.ok(db.y>=0&&db.y+db.height<=page.viewportSize().height+1,'Crew dialog clipped');
      await page.screenshot({path:path.join(output,`${width}-crew-edit.png`),fullPage:true});
    }
    await page.goto(base+'/operations?parentType=wedding&parentId=qa-w',{waitUntil:'domcontentloaded'});
    await page.getByLabel('Description',{exact:true}).fill('QA retry fee');
    await page.getByLabel('Agreed amount (₹)',{exact:true}).fill('500');
    await page.getByLabel('Freelancer name',{exact:true}).fill('QA Test Freelancer');
    await page.getByRole('button',{name:'Save agreed cost',exact:true}).click();
    await page.getByText('Fixture save conflict; retry',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),'QA retry fee');
    await page.getByRole('button',{name:'Save agreed cost',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('input')?.value==='');
    assert.equal(posts[0].cost.id,posts[1].cost.id,'retry changed idempotency key');
    assert.equal(posts[0].cost.amountPaise,50000);
    await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await page.getByRole('link',{name:/Costs & team payments/}).waitFor();
    const icons=await page.locator('link[rel="icon"]').evaluateAll(nodes=>nodes.map(n=>n.href));
    assert.ok(icons.some(v=>v.endsWith('/brand-logo.png')),'brand favicon missing');
    await page.screenshot({path:path.join(output,'home-shortcuts.png'),fullPage:true});
    assert.deepEqual(errors,[],'browser runtime errors');
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({results,interceptedSaves:posts.length,errors},null,2));
    console.log(JSON.stringify({responsiveChecks:results.length,interceptedSaves:posts.length,errors}));
  } finally { if(browser)await browser.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
