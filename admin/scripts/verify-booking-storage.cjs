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

    const booking={id:'qa-booking',customerId:'qa-customer',customerName:'QA Client',customerPhone:'9876543210',serviceType:'portrait',eventDate:'2027-01-15T10:00:00Z',eventLocation:'QA Studio',notes:'',status:'pending',assignedPhotographerId:null,assignedPhotographerName:null,price:null,paymentStatus:'unpaid',quotation:{status:'draft',totalAmount:null,lineItems:[],notes:'',version:0},advance:{status:'not_requested',amount:null,paidAmount:null},createdAt:'2026-10-29T10:00:00Z',updatedAt:'2026-10-29T10:00:00Z'};
    let saved;
    await page.route('**/api/**',r=>r.request().method()==='GET'?r.continue():r.fulfill({status:405,json:{error:'Fixture-only'}}));
    await page.route('**/api/admin/bookings',r=>r.fulfill({json:{bookings:[booking]}}));
    await page.route('**/api/admin/crew',r=>r.fulfill({json:{members:[]}}));
    await page.route('**/api/admin/disk-storage',r=>{
      if(r.request().method()==='GET')return r.fulfill({json:{disks:[{id:'qa-disk',name:'QA Disk',driveNumber:'1',capacityGb:100,physicalLocation:'Shelf'}],records:[],targets:[{key:'booking:qa-booking',label:'QA Client',parentType:'booking',bookingId:'qa-booking'}]}});
      saved=r.request().postDataJSON();return r.fulfill({json:{success:true}});
    });
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+'/bookings?open=qa-booking',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Photos & delivery',exact:true}).click();
    await page.getByRole('button',{name:'Add folder',exact:true}).waitFor({timeout:8000});
    await page.getByRole('button',{name:'Add folder',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'New folder record'});
    await editor.getByLabel('Registered disk',{exact:true}).selectOption('qa-disk');
    await editor.getByLabel('Folder path',{exact:true}).fill('Portrait/QA Client');
    await editor.getByLabel('Recorded data size (GB)',{exact:true}).fill('12.5');
    await editor.getByRole('button',{name:'Save',exact:true}).click();
    await editor.waitFor({state:'hidden'});
    assert.equal(saved.kind,'folder');assert.equal(saved.data.bookingId,'qa-booking');assert.equal(saved.data.sizeGb,12.5);
    await page.screenshot({path:path.join(output,'booking-storage-api.png'),fullPage:true});
    console.log(JSON.stringify({bookingStorage:'passed',interceptedSaves:1}));
  }finally{if(browser)await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
