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

    const captures=[];
    let attempt=0;
    await page.route('**/api/**',r=>r.request().method()==='GET'?r.continue():r.fulfill({status:405,json:{error:'Fixture-only write block'}}));
    await page.route('**/api/admin/customers',r=>r.fulfill({json:{customers:[]}}));
    await page.route('**/api/admin/bookings',r=>r.fulfill({json:{bookings:[]}}));
    await page.route('**/api/admin/new-job',r=>{
      if(r.request().method()==='GET')return r.fulfill({json:{customers:[]}});
      captures.push(r.request().postDataJSON());attempt++;
      return r.fulfill({status:409,json:{error:'Fixture-only save failure; retry your draft'}});
    });
    const checks=[];
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:width<500?844:1000});
      const ready=page.waitForResponse(r=>r.url().endsWith('/api/admin/new-job')&&r.request().method()==='GET');
      await page.goto(base+'/new',{waitUntil:'domcontentloaded'});
      await ready;
      await page.getByLabel('Customer’s name',{exact:true}).fill('QA Special Event');
      await page.getByLabel('Mobile number',{exact:true}).fill('9876543210');
      await page.getByRole('button',{name:'Continue',exact:true}).click();
      await page.getByLabel('Type of shoot',{exact:true}).selectOption('other');
      await page.getByLabel('Special event name',{exact:true}).fill('QA Family celebration');
      await page.getByRole('button',{name:'Increase Photography',exact:true}).click();
      await page.getByRole('button',{name:'Increase Photography',exact:true}).click();
      await page.getByRole('button',{name:'Increase Drone',exact:true}).click();
      assert.equal(await page.getByLabel('Photography quantity',{exact:true}).inputValue(),'2');
      await page.getByLabel('Event date',{exact:true}).fill('2027-01-15');
      await page.getByLabel('Venue or address',{exact:true}).fill('QA Function Hall');
      const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(size.scroll<=size.width+1,'quantity form overflow');checks.push({width,...size});
      await page.screenshot({path:path.join(output,`${width}-shoot-requirements.png`),fullPage:true});
      await page.getByRole('button',{name:'Continue',exact:true}).click();
      await page.getByText('Photography × 2 · Drone × 1',{exact:true}).waitFor();
      if(width===390){
        await page.getByRole('button',{name:'Save booking',exact:true}).click();
        await page.getByText('Fixture-only save failure; retry your draft',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Save booking',exact:true}).click();
        await page.getByText('Fixture-only save failure; retry your draft',{exact:true}).waitFor();
      }
    }
    assert.equal(captures.length,2);assert.equal(captures[0].requestId,captures[1].requestId);assert.equal(captures[0].customLabel,'QA Family celebration');assert.deepEqual(captures[0].serviceRequirements,{photography:2,drone:1});
    console.log(JSON.stringify({quantityForms:checks,interceptedFailedSaves:attempt,stableRetry:true}));
  }finally{if(browser)await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
