# Team24Moments — Claude Code Prompt Sequence

One prompt per session. Never combine prompts.
Always start every session with the BOOT prompt first.

---

## BOOT PROMPT — paste this at the start of EVERY session

```
Read SPEC.md completely before doing anything else.
Do not write a single line of code until you have read the entire file.
After reading, tell me:
1. What the three components are
2. What the three user roles are
3. What region Firebase is deployed to
4. Where photos are stored (not Firebase Storage)
5. What the payment rule for iOS is

Only after you answer those five questions correctly should you proceed
with the task I give you next.
```

---

## Read SPEC.md completely before doing anything else.
Do not write a single line of code until you have read the entire file.
After reading, tell me:
1. What the three components are
2. What the three user roles are
3. What region Firebase is deployed to
4. Where photos are stored (not Firebase Storage)
5. What the payment rule for iOS is

Only after you answer those five questions correctly should you proceed
with the task I give you next.
```

---

### Prompt 1-B — TypeScript types

```
Task: Create the complete TypeScript types file.

Copy the exact types from SPEC.md Section 18 into:
- mobile/types/index.ts
- admin/types/index.ts

Both files must be identical. Do not modify any type names,
field names, or values from the spec.

After creating the files, verify by listing every interface name
and confirming it matches Section 18 exactly.

Do not create any other files in this session.
```

---

### Prompt 1-C — Firebase security rules

```
Task: Create the Firestore security rules file.

Copy the exact security rules from SPEC.md Section 7 into:
firestore.rules (at the project root)

Also create firestore.indexes.json with the indexes listed in the
comments of each collection in SPEC.md Section 6.

Format for firestore.indexes.json:
{
  "indexes": [
    {
      "collectionGroup": "bookings",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "customerId", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}

Create all required indexes from the spec comments.
Do not modify the security rules. Copy them exactly.
After creating the file, read it back and confirm the
payments write rule says: allow write: if false;
```

---

### Prompt 1-D — Firebase init files

```
Task: Create Firebase initialization files for all three components.

1. mobile/lib/firebase.ts
   Use the pattern from SPEC.md Section 5.
   Export: auth, db
   Use EXPO_PUBLIC_ prefixed env vars.

2. admin/lib/firebase-admin.ts
   Initialize Firebase Admin SDK for server-side use.
   Use process.env variables (no NEXT_PUBLIC_ prefix).
   Export: adminApp, adminDb, adminAuth
   Add comment: // Server only — never import in client components

3. admin/lib/firebase-client.ts
   Initialize Firebase client SDK for client components.
   Export: clientAuth, clientDb
   Use NEXT_PUBLIC_ prefixed env vars.

4. functions/src/lib/admin.ts
   Initialize Firebase Admin SDK for Cloud Functions.
   Export: db, auth, messaging

After creating all files, confirm:
- admin/lib/firebase-admin.ts uses FIREBASE_PRIVATE_KEY (not NEXT_PUBLIC)
- mobile/lib/firebase.ts uses EXPO_PUBLIC_ vars
- No API keys are hardcoded anywhere
```

---

### Prompt 1-E — R2 storage client

```
Task: Create the Cloudflare R2 client.

Create functions/src/lib/r2.ts with:
- r2Client using @aws-sdk/client-s3
- BUCKET constant
- R2_PUBLIC_URL constant
- generatePresignedUploadUrl(key, contentType) function
- getPublicUrl(key) function
- deleteObject(key) function

Use the endpoint format from SPEC.md Section 8.

Also create admin/lib/r2.ts as an identical copy
(admin panel also needs to generate presigned URLs).

After creating, verify:
- endpoint uses process.env.R2_ACCOUNT_ID
- credentials use R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY
- generatePresignedUploadUrl returns a string Promise
- presigned URL expires in 3600 seconds
```

---

## PHASE 2 — Cloud Functions (one function per session)

### Prompt 2-A — Dependencies and project setup

```
Task: Set up the functions package.json and tsconfig.

In functions/package.json add these exact dependencies:
firebase-admin: ^12.0.0
firebase-functions: ^4.0.0
@aws-sdk/client-s3: ^3.0.0
@aws-sdk/s3-request-presigner: ^3.0.0
razorpay: ^2.0.0
pdf-lib: ^1.17.1
zod: ^3.0.0

And these devDependencies:
typescript: ^5.0.0
@types/node: ^20.0.0

Create functions/tsconfig.json with:
- target: ES2020
- module: commonjs
- strict: true
- outDir: lib
- rootDir: src

Create functions/src/index.ts that just has a comment:
// Cloud Function exports go here

Do not write any function logic yet.
```

---

### Prompt 2-B — sendPushNotification utility

```
Task: Create the push notification utility function only.

Create functions/src/notifications/send.ts

This is a utility — NOT an exported Cloud Function.
It is called by other functions internally.

Function signature:
async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string>
): Promise<void>

Behavior:
1. Fetch users/{userId} from Firestore
2. If fcmToken is null, log warning and return (do not throw)
3. Send FCM message using admin.messaging().send()
4. On FCM error, log the error but do not throw
   (notification failure must never crash the parent function)

Export this function as a named export.

Use the NotificationType constants from SPEC.md Section 14.

After creating, confirm: the function never throws — it only logs errors.
```

---

### Prompt 2-C — setUserRole function

```
Task: Create the setUserRole Cloud Function only.

Create functions/src/auth/setUserRole.ts

This is an HTTPS Callable function.
Follow the Cloud Functions pattern from SPEC.md Section 19 exactly.

Input schema (Zod):
{ uid: string (min 1), role: enum ['photographer', 'customer'] }

Steps:
1. Check request.auth exists → throw unauthenticated if not
2. Fetch caller's user doc, check role == 'admin' → throw permission-denied if not
3. Validate input with Zod → throw invalid-argument if fails
4. Set custom claim: admin.auth().setCustomUserClaims(uid, { role })
5. Update users/{uid}: { role, updatedAt: FieldValue.serverTimestamp() }
6. Return: { success: true }

Export from functions/src/index.ts as:
export const setUserRole = ...

Do not create any other functions in this session.
After creating, show the complete file contents.
```

---

### Prompt 2-D — onBookingStatusChange trigger

```
Task: Create the onBookingStatusChange Firestore trigger only.

Create functions/src/triggers/onBookingStatusChange.ts

This is a Firestore onUpdate trigger on bookings/{bookingId}.

Logic — check what status changed TO:
- 'confirmed':   FCM to customer, type: 'booking_confirmed'
- 'in_progress': FCM to customer, type: 'booking_in_progress'
- 'completed':   FCM to customer, type: 'job_completed'
                 AND FCM to admin user (fetch admin from users where role=='admin')
- 'delivered':   FCM to customer, type: 'photos_ready'

Only fire FCM if the status field actually changed
(compare change.before.data().status to change.after.data().status).
If status did not change, return early.

Use sendPushNotification from notifications/send.ts for all FCM calls.

Use message titles and bodies from the table in SPEC.md Section 14.

Export from functions/src/index.ts.

After creating, confirm: the function returns early if status did not change.
```

---

### Prompt 2-E — createPaymentOrder function

```
Task: Create the createPaymentOrder Cloud Function only.

Create functions/src/payment/createOrder.ts

This is an HTTPS Callable function. Admin only.

Read SPEC.md Section 9 Function 1 and Section 12 completely
before writing any code.

Input schema (Zod):
{ bookingId: string (min 1) }

Steps (in exact order):
1. Auth check → unauthenticated if no auth
2. Admin role check → permission-denied if not admin
3. Validate input with Zod
4. Fetch bookings/{bookingId} — throw not-found if missing
5. Check booking.price is not null — throw failed-precondition if null
   with message: 'Set a price before requesting payment'
6. Check booking.paymentStatus == 'unpaid'
   throw failed-precondition if 'requested' with: 'Payment already requested'
   throw failed-precondition if 'paid' with: 'Booking already paid'
7. Initialize Razorpay with env keys
8. Create Razorpay order:
   amount: booking.price (already in paise)
   currency: 'INR'
   receipt: bookingId
9. Write to payments collection:
   { bookingId, customerId: booking.customerId, amount: booking.price,
     currency: 'INR', razorpayOrderId: order.id,
     razorpayPaymentId: null, razorpaySignature: null,
     status: 'created', failureReason: null,
     createdAt: FieldValue.serverTimestamp(), paidAt: null }
10. Update booking in Firestore:
    { paymentStatus: 'requested', paymentOrderId: order.id,
      updatedAt: FieldValue.serverTimestamp() }
11. Send FCM to customer using sendPushNotification
    title: 'Payment requested'
    body: `₹${booking.price / 100} due for your booking`
    data: { type: 'payment_request', bookingId }
12. Return: { orderId: order.id, amount: booking.price, currency: 'INR' }

Export from functions/src/index.ts.

CRITICAL: Steps 9 and 10 must use a Firestore batch write so they
are atomic. If Razorpay order creation fails, nothing is written
to Firestore.

After creating, show the complete file and confirm the batch write.
```

---

### Prompt 2-F — handlePaymentWebhook function

```
Task: Create the handlePaymentWebhook Cloud Function only.

Create functions/src/payment/webhook.ts

This is an HTTPS (NOT callable) raw endpoint function.
Use onRequest, not onCall.

Read SPEC.md Section 9 Function 2 and Section 12 completely
before writing any code.

CRITICAL SECURITY — implement in this exact order:
1. Get raw request body as Buffer/string BEFORE any JSON parsing
   Use getRawBody or set rawBody flag in Firebase Functions config
2. Read header x-razorpay-signature
3. If signature header is missing → return 400 immediately
4. Compute HMAC-SHA256 of raw body string using RAZORPAY_WEBHOOK_SECRET
   Use Node.js crypto: crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
5. Compare computed to header using crypto.timingSafeEqual
   → return 400 if mismatch
6. NOW parse body as JSON
7. Handle event 'payment.captured':
   a. Extract: razorpayOrderId = payload.payment.entity.order_id
               razorpayPaymentId = payload.payment.entity.id
               razorpaySignature = (from headers, already verified)
   b. Query payments collection: where razorpayOrderId == orderId, limit 1
   c. If payment not found → log error, return 200 (webhook must always get 200)
   d. Check payment.status != 'paid' (idempotency — may already be processed)
   e. Firestore batch:
      - Update payment: { status: 'paid', razorpayPaymentId, razorpaySignature,
          paidAt: FieldValue.serverTimestamp() }
      - Update booking: { paymentStatus: 'paid', paymentId: razorpayPaymentId,
          updatedAt: FieldValue.serverTimestamp() }
   f. FCM to customer: title 'Payment confirmed', type 'payment_confirmed'
   g. FCM to admin: title 'Payment received', type 'payment_received'
8. Handle event 'payment.failed':
   a. Find payment by orderId
   b. Update payment: { status: 'failed', failureReason }
   c. Update booking: { paymentStatus: 'failed', updatedAt }
   d. FCM to customer: 'Payment failed — please try again'
9. All other events: log and return 200
10. Always return 200 to Razorpay — never return 4xx/5xx for valid webhooks

Export from functions/src/index.ts.

After creating, confirm:
- Raw body is read before JSON parsing
- timingSafeEqual is used (not ==)
- Function always returns 200 for valid webhook calls
- Idempotency check exists (skip if already paid)
```

---

### Prompt 2-G — generateCertificate function

```
Task: Create the generateCertificate Cloud Function only.

Create functions/src/certificates/generate.ts

This is an HTTPS Callable function. Admin only.

Input schema (Zod):
{ photographerId: string, templateType: enum ['participation','excellence','service'] }

Steps:
1. Auth check + admin role check
2. Validate input
3. Fetch users/{photographerId} — throw not-found if missing
   Throw failed-precondition if user.role != 'photographer'
4. Generate PDF using pdf-lib:
   - A4 landscape (841.89 x 595.28 points)
   - White background
   - Gold border (use rgb(0.788, 0.659, 0.298) for #C9A84C)
   - Text: certificate type title, photographer name, today's date
   - Font: StandardFonts.HelveticaBold for title, StandardFonts.Helvetica for body
5. Convert PDF to Buffer
6. Upload to Firebase Storage:
   Path: photographers/{photographerId}/certificates/{ISO-date}-{templateType}.pdf
   Content-Type: application/pdf
7. Get download URL from Firebase Storage
8. Send FCM to photographer:
   title: 'New certificate available'
   body: 'Your {templateType} certificate is ready to download'
   data: { type: 'certificate_ready' }
9. Return: { certificateUrl }

Export from functions/src/index.ts.

Do not use any external fonts or images in the PDF.
Use only pdf-lib StandardFonts.
```

---

## PHASE 3 — Admin Panel (one page per session)

### Prompt 3-A — Next.js project setup

```
Task: Set up the admin Next.js project configuration only.

In the admin/ directory, create or update:

1. admin/package.json with exact dependencies from SPEC.md Section 3
   (next, firebase-admin, firebase, @aws-sdk/client-s3, razorpay,
   recharts, react-query, react-hook-form, zod, papaparse, pdf-lib)

2. admin/tsconfig.json with strict: true

3. admin/next.config.js — standard config, no special options needed yet

4. admin/middleware.ts
   Protect all routes except /login and /pay/*
   Read Firebase ID token from cookie named 'firebase-token'
   Verify using Firebase Admin SDK (via admin/lib/firebase-admin.ts)
   Check custom claim role == 'admin'
   Redirect to /login if invalid
   Redirect to /login if not admin role

5. admin/app/layout.tsx — root layout with ReactQueryProvider

6. admin/app/(auth)/login/page.tsx
   Simple login form: email + password
   Uses Firebase client SDK signInWithEmailAndPassword
   On success: store ID token in cookie 'firebase-token', redirect to /
   On failure: show error message
   Style: centered card, dark navy background, gold accent button

Do not build any dashboard pages yet.
Only these setup files.
```

---

### Prompt 3-B — Dashboard page

```
Task: Build the admin dashboard page only.

Create admin/app/(dashboard)/page.tsx

Read SPEC.md Section 11 for requirements.

This page is a server component that fetches initial data,
with client components for real-time updates.

Four stat cards at top:
1. Total bookings this month
   Query: bookings where createdAt >= start of current month
2. Pending unassigned bookings
   Query: bookings where status == 'pending' AND assignedPhotographerId == null
3. Payments received this month (sum of payment amounts)
   Query: payments where status == 'paid' AND paidAt >= start of current month
4. Active photographers
   Query: bookings where status == 'in_progress' (count distinct photographers)

Below stats, two columns (60/40 split):
Left: Recent bookings table — last 10 bookings, columns: customer name,
      service type, event date, status badge, payment badge
Right: Recent payments list — last 10 payments, show amount, customer,
       status, date

Use Recharts for NO chart on this page (dashboard has stats only, not charts).
Charts are only on the /reports page.

Use react-query with refetchInterval: 30000 for real-time feel.

Status badge colors (use Tailwind or inline styles):
pending: amber background
confirmed: blue background
in_progress: green background
completed: gray background
delivered: purple background

All monetary values displayed as ₹X,XXX (Indian number format).
Use toLocaleString('en-IN') for all currency display.

After building, confirm: no chart libraries imported on this page.
```

---

### Prompt 3-C — Bookings management page

```
Task: Build the bookings management page only.

Create admin/app/(dashboard)/bookings/page.tsx
And the slide-over detail panel as a separate component.

Table columns: ID (first 8 chars), Customer Name, Service Type,
Event Date, Status, Photographer Assigned, Payment Status, Actions

Filters (top of page):
- Status filter (dropdown): All, Pending, Confirmed, In Progress, Completed
- Payment filter (dropdown): All, Unpaid, Requested, Paid
- Search: by customer name (client-side filter on loaded data)

Actions column per row (icon buttons with tooltips):
- View detail → opens slide-over
- [Only show if status == 'pending'] Assign photographer button
- [Only show if price is null] Set price button
- [Only show if paymentStatus == 'unpaid' AND price is not null]
  Request Payment button → calls createPaymentOrder Cloud Function
- [Only show if deliveryStatus == 'uploaded' AND paymentStatus == 'paid']
  Release Photos button → sets delivery.released = true

Slide-over detail panel (right side, overlay):
Sections:
1. Booking info (all fields, read-only display)
2. Assign photographer: dropdown of active photographers + save button
3. Set price: number input in rupees (display) stored as paise (Firestore)
   Show: "Enter amount in rupees. ₹5000 = 500000 paise (stored internally)"
4. GPS map: show google map with gpsLog points from workLogs
   Only show if workLog exists for this booking
5. Chat thread: real-time messages from messages collection
   Text input to send message as admin
6. Storage record: form to add disk/drive/location info
7. Work log: display hours submitted by photographer

CRITICAL for price input:
- User types rupees (e.g. 5000)
- Store as rupees * 100 in Firestore (e.g. 500000)
- Display everywhere as rupees (divide by 100)
- Never store raw user input — always convert

After building, confirm the price conversion logic is correct.
```

---

### Prompt 3-D — Photographers management page

```
Task: Build the photographers management page only.

Create admin/app/(dashboard)/photographers/page.tsx

Table of all photographers (query users where role == 'photographer').
Columns: Name, Email, Phone, Total Jobs (count bookings assigned),
Active Jobs (count in_progress), Status (isActive badge), Actions

Actions per row:
- View profile (shows booking history)
- Toggle active/inactive (updates users/{uid}.isActive)
- Generate certificate (opens modal with template type selector,
  calls generateCertificate Cloud Function)

Add Photographer button (top right) → opens modal:
Form fields: Name, Email, Phone, Password (min 8 chars)
On submit:
1. Call setUserRole Cloud Function — wait, this creates the account
   Actually: use Firebase Admin SDK via an API route (POST /api/photographers)
   API route: creates Firebase Auth account + writes users document + sets custom claim
   The form calls this API route, not directly Firebase
2. Show success toast, close modal, refresh table

Create admin/app/api/photographers/route.ts:
POST handler:
1. Verify request is from logged-in admin (check firebase-token cookie)
2. Zod validate body: { name, email, phone, password }
3. Create Firebase Auth user with email + password
4. Set custom claim: role = 'photographer'
5. Write users/{uid} document:
   { uid, role: 'photographer', name, email, phone,
     fcmToken: null, isActive: true,
     profilePhotoUrl: null,
     createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
6. Return: { success: true, uid }

After building, confirm the API route uses Firebase Admin SDK
(not client SDK) and runs server-side only.
```

---

### Prompt 3-E — Storage records page

```
Task: Build the storage records page only.

Create admin/app/(dashboard)/storage/page.tsx

This page manages physical storage records (hard disk tracking).
Read SPEC.md Section 6 StorageRecordDocument for all fields.

Table columns: Booking ID (link to booking), Disk Name,
Drive Number, Physical Location, Folder Path, Date, Actions

Actions: Edit record, Delete record (soft confirmation required)

Add Record button → opens modal form:
Fields:
- Booking ID: searchable dropdown (search bookings by customer name)
- Disk Name: text input
- Drive Number: text input
- Physical Location: text input (e.g. "Shelf A, Cabinet 2")
- Folder Path: text input (e.g. "/Weddings/2024/CustomerName")
- Notes: textarea

Search and filter:
- Search by disk name
- Filter by booking ID

On save: write to storageRecords collection with createdByAdminId.

After building, confirm: only admin can access this page
(middleware already handles this, just confirm no client-side
role check is needed here).
```

---

### Prompt 3-F — Reports page and CSV export

```
Task: Build the reports page only.

Create admin/app/(dashboard)/reports/page.tsx

Date range picker at top (default: current month).
All charts use Recharts. All data fetched based on selected date range.

Section 1 — Revenue chart
Bar chart: revenue by month for the selected range
Data: sum of payments.amount where status == 'paid', grouped by month
Y axis: ₹ amount (formatted with en-IN locale)
X axis: month names

Section 2 — Bookings by service type
Pie chart: count of bookings grouped by serviceType
Labels show: service type name + count + percentage

Section 3 — Photographer performance table
Columns: Photographer Name, Jobs Completed, Avg Rating, Total Hours
Data: join workLogs + ratings + bookings
Sort by jobs completed descending

Section 4 — Payment summary
Three metric cards: Total Collected, Pending Payments, Failed Payments

Export CSV button (top right):
Uses papaparse to generate CSV from the currently loaded report data.
CSV includes: booking ID, customer name, service type, event date,
photographer, amount, payment status, date paid.
Trigger: download via URL.createObjectURL in browser.
No server call needed — pure client-side CSV generation.

After building, confirm: CSV export is entirely client-side,
no API route needed.
```

---

### Prompt 3-G — iOS payment page

```
Task: Build the iOS payment page only.

Create admin/app/pay/[bookingId]/page.tsx

This page is opened in Safari by iOS users. It must work without
being logged in to the admin panel (customers access it).

This is a server component for initial data fetch.

Server-side:
1. Fetch bookings/{bookingId} using Firebase Admin SDK
2. If booking not found → show "Booking not found" page
3. If booking.paymentStatus != 'requested' → show appropriate message:
   - 'paid': "This payment has already been completed"
   - 'unpaid': "Payment has not been requested yet"
4. Pass booking data and paymentOrderId to client component

Client component (PaymentClient.tsx):
1. Load Razorpay script: https://checkout.razorpay.com/v1/checkout.js
2. On script load, auto-open Razorpay checkout with:
   key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID (public key only)
   amount: booking.price
   currency: 'INR'
   order_id: booking.paymentOrderId
   name: 'Team24Moments Photography'
   description: booking.serviceType + ' session'
   theme: { color: '#C9A84C' }
3. On payment success handler:
   window.location.href = `${DEEP_LINK_SCHEME}://payment-success?bookingId=${bookingId}`
4. On payment dismiss: show "Payment cancelled" with retry button
5. On payment error: show error message with retry button

Styling:
- Mobile-first (opened on customer's phone)
- Dark navy background (#1A1A2E)
- Gold accent (#C9A84C)
- Studio logo centered
- Booking summary card (service type, date, amount due)
- Large "Pay Now" button that triggers Razorpay on click
- Not just auto-open — show a proper page first, then Pay Now button

CRITICAL: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID is the PUBLIC key.
Never expose RAZORPAY_KEY_SECRET in this page.

After building, confirm: no secret keys in this component.
```

---

## PHASE 4 — Mobile App (one screen at a time)

### Prompt 4-A — Expo project setup

```
Task: Set up the Expo project configuration only.

In the mobile/ directory:

1. Create app.json with the exact content from SPEC.md Section 10
   (all iOS and Android settings, permissions, plugins)

2. Create mobile/package.json with all dependencies from SPEC.md Section 3

3. Create mobile/lib/firebase.ts using SPEC.md Section 5 pattern

4. Create mobile/hooks/useAuth.ts
   Implement the authentication flow from SPEC.md Section 10
   exactly as described including:
   - onAuthStateChanged subscription
   - Fetch users/{uid} from Firestore after auth
   - Check isActive — sign out if false
   - Route based on role using Expo Router
   - Update fcmToken on every launch
   - Return AuthState interface from types/index.ts

5. Create mobile/app/_layout.tsx
   Root layout that:
   - Wraps app with ReactQueryProvider
   - Runs useAuth hook
   - Shows loading screen while auth is resolving
   - Deep link handler for team24moments://payment-success
     (Linking.addEventListener as described in SPEC.md Section 10)

Do not build any screens yet.
Only setup files.

After creating, confirm useAuth.ts handles the case where
role == 'admin' by signing out.
```

---

### Prompt 4-B — Login screen

```
Task: Build the login screen only.

Create mobile/app/(auth)/login.tsx

This is the single entry point for both photographers and customers.
Role-based routing happens in useAuth after login, not on this screen.

Screen contents:
- Studio logo (placeholder image component for now)
- "Welcome back" heading
- Email input (keyboard type: email-address, autoCapitalize: none)
- Password input (secureTextEntry: true)
- "Sign In" button
- "New customer? Create account" link → navigates to register.tsx
- Error message display (below button, red text)

Logic:
1. Use React Hook Form + Zod for form validation
   Schema: { email: z.string().email(), password: z.string().min(6) }
2. On submit: Firebase signInWithEmailAndPassword
3. Loading state: disable button, show ActivityIndicator
4. On error: parse Firebase error codes to human-readable messages:
   'auth/user-not-found' → 'No account found with this email'
   'auth/wrong-password' → 'Incorrect password'
   'auth/too-many-requests' → 'Too many attempts. Try again later'
   all others → 'Sign in failed. Please try again'
5. On success: useAuth hook handles routing automatically

Also create mobile/app/(auth)/register.tsx for customer registration:
Same style. Fields: Full Name, Email, Phone, Password, Confirm Password
On submit:
1. Firebase createUserWithEmailAndPassword
2. Write users/{uid} with role: 'customer' and isActive: true
3. Loading and error states same pattern as login

Styling: dark navy background (#1A1A2E), gold accent buttons,
white card containing the form, clean and minimal.

After building, confirm: the login screen does NOT contain any
role-checking logic. That lives only in useAuth.
```

---

### Prompt 4-C — Photographer job list screen

```
Task: Build the photographer home screen (job list) only.

Create mobile/app/(photographer)/index.tsx

Read SPEC.md Section 10 Photographer screens Screen 2.

Query: bookings where assignedPhotographerId == currentUser.uid
       AND status NOT IN ['completed', 'delivered']
       ORDER BY eventDate ASC

Each booking card shows:
- Service type (title)
- Customer name
- Event date and time (formatted)
- Location (truncated to 1 line)
- Status badge (color coded per SPEC.md)
- If paymentStatus == 'unpaid' or 'requested': show subtle payment indicator

FlatList with:
- Pull to refresh (refreshing prop + refetch)
- Empty state: centered illustration placeholder + "No jobs assigned yet" text
  + "Jobs assigned by the studio will appear here" subtitle

Loading state: show 3 skeleton card placeholders while data loads.

Error state: "Could not load jobs" with retry button.

Tap on card → navigate to /(photographer)/job/[id]

Bottom tab navigation (create _layout.tsx for photographer section):
Tabs: Jobs (home), History, Certificates, Profile
Use @expo/vector-icons for tab icons.

After building, confirm the query only shows
non-completed, non-delivered bookings.
```

---

### Prompt 4-D — Photographer job detail screen

```
Task: Build the photographer job detail screen only.

Create mobile/app/(photographer)/job/[id].tsx

Read SPEC.md Section 10 Screen 3 completely before writing.

Display sections:
1. Booking info (service type, date, time, location)
   Location tappable → opens Google Maps via Linking.openURL
   Customer phone tappable → opens dialer via Linking.openURL('tel:...')

2. Status section with action button:
   RULE: status transitions are ONE WAY: confirmed → in_progress → completed
   - If status == 'confirmed': show "Start Job" button (green)
     On tap:
     a. Request foreground location permission
     b. If denied: show alert "Location permission needed to start the job.
        Please enable in Settings." — do NOT proceed
     c. If granted: update booking status to 'in_progress' in Firestore
     d. Start GPS interval (60 seconds) using expo-location
     e. Store interval reference in component state + AsyncStorage key
        so it survives background if needed
   - If status == 'in_progress': show "Complete Job" button (blue)
     On tap: show WorkHoursModal (see below)
   - If status == 'completed' or 'delivered': show read-only status

3. WorkHoursModal (Bottom Sheet or Modal):
   Fields:
   - Hours worked (numeric input, required, min 0.5, max 24)
   - Notes (text area, optional)
   On submit:
   a. Stop GPS interval
   b. Write workLog document to Firestore:
      { bookingId, photographerId: currentUser.uid,
        hoursWorked, gpsLog: [], notes,
        submittedAt: serverTimestamp() }
      Note: gpsLog in the workLog document is populated by the
      GPS polling during the job. The workLog document should
      already exist (created when job started) — update it.
   c. Update booking status to 'completed'
   d. Close modal

4. Messages tab (bottom of screen, scrollable):
   Real-time listener: messages where bookingId == current booking ID
   ORDER BY sentAt ASC
   Show messages as chat bubbles (admin = left, photographer = right)
   Text input at bottom to send message
   On send: write to messages collection with senderRole: 'photographer'

GPS tracking implementation:
- On "Start Job": create workLog document first with empty gpsLog array
  Then start interval that appends to workLog.gpsLog using arrayUnion
- Store workLogId in component state AND AsyncStorage
  (so it persists if app is closed and reopened during job)
- On component mount: check if there's an active workLogId in AsyncStorage
  If yes: resume GPS interval
- On "Complete Job": clear interval, clear AsyncStorage key

After building, confirm:
1. GPS permission is checked before starting (not assumed)
2. workLog document is created at job start, not job end
3. GPS interval uses arrayUnion (not array replacement)
```

---

### Prompt 4-E — Customer home and booking screens

```
Task: Build the customer home screen and booking form only.
Two screens in this session (they are tightly coupled).

Screen 1: mobile/app/(customer)/index.tsx (Home)

Content:
- Header: Studio name "Team24Moments" + subtitle
- Portfolio section:
  Title "Our Work"
  Horizontal FlatList of portfolio images
  Load from Firebase Storage path: portfolio/
  Use getDownloadURL for each image
  Show placeholder if no images yet
- Services section:
  Title "Our Services"
  Vertical list of service type cards
  Each card: service name, brief description, "Book Now" button
  Service types from ServiceType enum in types/index.ts
  "Book Now" navigates to /(customer)/book with serviceType pre-selected
- Global "Book a Session" button at bottom

Bottom tabs for customer: Home, My Bookings, Notifications, Profile

Screen 2: mobile/app/(customer)/book.tsx (Booking Form)

Form fields (React Hook Form + Zod):
1. Service type: Picker/Select dropdown (pre-filled if coming from home)
2. Event date: DateTimePicker (future dates only, min: tomorrow)
3. Event time: TimePicker
4. Location: TextInput
   Optional "Pin on Map" button: opens MapPicker component
   (MapPicker: full screen map with draggable marker, confirm button)
5. Notes: TextArea (optional)

Zod schema:
{
  serviceType: z.enum(['wedding','portrait','event','corporate','maternity','newborn','other']),
  eventDate: z.date().min(tomorrow),
  eventLocation: z.string().min(5, 'Please describe the location'),
  notes: z.string().optional(),
}

On submit:
1. Show loading state
2. Write to bookings collection:
   {
     customerId: currentUser.uid,
     customerName: currentUser.name,
     customerPhone: currentUser.phone,
     serviceType, eventDate: Timestamp.fromDate(date),
     eventLocation, eventLocationCoords (if pinned, else null),
     notes: notes ?? '',
     status: 'pending',
     assignedPhotographerId: null,
     assignedPhotographerName: null,
     price: null,
     paymentStatus: 'unpaid',
     paymentOrderId: null,
     paymentId: null,
     deliveryStatus: 'pending',
     adminNotes: '',
     createdAt: serverTimestamp(),
     updatedAt: serverTimestamp(),
   }
3. On success: navigate to /(customer)/bookings with success toast

After building, confirm:
- eventDate validation rejects past dates
- price is null on creation (admin sets it later)
- customerName and customerPhone are denormalized from user document
```

---

### Prompt 4-F — Customer booking list and detail screens

```
Task: Build the customer bookings list and booking detail screens.

Screen 1: mobile/app/(customer)/bookings.tsx

Query: bookings where customerId == currentUser.uid ORDER BY createdAt DESC

Filter tabs at top: All | Active | Completed
Active = status in ['pending','confirmed','in_progress']
Completed = status in ['completed','delivered']

Each booking card:
- Service type (bold title)
- Event date (formatted)
- Status badge (color coded)
- Payment badge:
  unpaid: red "Payment Pending"
  requested: amber "Payment Due ₹X,XXX"
  paid: green "Paid"
- Tap → navigate to booking/[id]

Empty state per tab. Pull to refresh. Loading skeletons.

Screen 2: mobile/app/(customer)/booking/[id].tsx

Listen in real-time (onSnapshot) to bookings/{id}

Sections:
1. Booking summary (service, date, location, assigned photographer name if set)

2. Status timeline component:
   5 steps: Pending → Confirmed → In Progress → Completed → Photos Ready
   Show current step highlighted, previous steps completed (checkmark),
   future steps grayed out. Map status field to step:
   pending=1, confirmed=2, in_progress=3, completed=4, delivered=5

3. Payment section:
   if paymentStatus == 'unpaid': gray card "Payment will be requested soon"
   if paymentStatus == 'requested':
     Card with: amount (₹X,XXX), "Pay Now" button
     PAY NOW LOGIC (from SPEC.md Section 10):
       if Platform.OS == 'ios':
         Linking.openURL(`${process.env.EXPO_PUBLIC_PAYMENT_WEB_URL}/${bookingId}`)
       else (android):
         Open Razorpay SDK checkout with booking.paymentOrderId
         On success: show success UI, refetch booking
         On failure: show error message
   if paymentStatus == 'paid':
     Green card: "Paid ₹X,XXX" with payment date

4. Photos section (only when deliveryStatus == 'released'):
   Listen to deliveries where bookingId == current booking, limit 1
   If released == true:
     Grid of thumbnailUrls (3 column grid)
     Tap photo → full screen viewer with swipe
     Download All button: downloads each photoUrl to device gallery
       Uses expo-media-library with MEDIA_LIBRARY permission
       Show progress indicator (X of Y saved)
   If not released: gray card "Photos will appear here after delivery"

5. Rating section (only when deliveryStatus == 'released' AND no rating exists):
   Check ratings collection: where bookingId == id AND customerId == uid
   If no rating exists: show star rating component (1-5) + feedback textarea + Submit
   If rating exists: show "You rated this session X stars"
   On submit: write to ratings collection

6. Re-book button (shown after status == 'delivered'):
   On tap: navigate to /(customer)/book with serviceType pre-filled

After building, confirm:
1. onSnapshot is used (real-time, not one-time fetch)
2. Photos only show when released == true (not uploaded)
3. iOS payment uses Linking.openURL (not Razorpay SDK)
4. Android payment uses Razorpay SDK
5. Rating can only be submitted once
```

---

### Prompt 4-G — Notifications and Profile screens

```
Task: Build the notifications and profile screens.
Two simple screens in this session.

Screen 1: mobile/app/(customer)/notifications.tsx
AND mobile/app/(photographer)/notifications.tsx (same component, shared)

Create a shared component: mobile/components/NotificationsList.tsx

FCM notifications received by the app are stored locally
using AsyncStorage under key 'notifications'.

In the root layout (_layout.tsx), add:
messaging().onMessage(async remoteMessage => {
  const existing = JSON.parse(await AsyncStorage.getItem('notifications') ?? '[]');
  const newNotif = {
    id: Date.now().toString(),
    title: remoteMessage.notification?.title ?? '',
    body: remoteMessage.notification?.body ?? '',
    data: remoteMessage.data,
    receivedAt: new Date().toISOString(),
    read: false,
  };
  await AsyncStorage.setItem('notifications', JSON.stringify([newNotif, ...existing].slice(0, 50)));
  // Keep max 50 notifications
});

NotificationsList component:
- FlatList of stored notifications
- Each item: title (bold), body, time ago string, unread dot if read==false
- Tap → mark as read, navigate to relevant screen based on data.type:
  payment_request → booking/[data.bookingId]
  photos_ready → booking/[data.bookingId]
  job_assigned → job/[data.bookingId] (photographer only)
  others → stay on notifications screen
- Swipe to delete individual notification
- "Clear all" button at top right

Screen 2: mobile/app/(customer)/profile.tsx
AND mobile/app/(photographer)/profile.tsx (different fields)

Customer profile:
- Avatar circle with initials (name first letter)
- Display: Name, Email, Phone
- Edit button: allows editing name and phone only
  On save: update users/{uid} in Firestore
- Booking count (query count of their bookings)
- Logout button: Firebase signOut + clear AsyncStorage + navigate to login

Photographer profile:
- Same structure
- Additional: show total jobs completed (count)
- Logout button same behavior

Shared: Change Password option for both:
  Firebase sendPasswordResetEmail(email)
  Show "Password reset email sent" on success

After building, confirm: logout clears AsyncStorage notifications.
```

---

## PHASE 5 — Verification Prompts (run after each phase)

### Verify Phase 2 (after all Cloud Functions)

```
Review all Cloud Functions we have built so far.
Check each one against SPEC.md Section 9.

For each function, confirm:
1. Auth check is present
2. Role check is present
3. Zod validation is present
4. try/catch is present
5. Proper HttpsError types are used
6. Export exists in functions/src/index.ts

For handlePaymentWebhook specifically:
1. Show me the exact line where raw body is read
2. Show me the exact line where HMAC is computed
3. Show me the exact line where timingSafeEqual is used
4. Confirm the function returns 200 for ALL valid webhook calls

List any issues found. Fix them before proceeding to Phase 3.
```

---

### Verify Phase 3 (after admin panel)

```
Review the admin panel we have built.

Check:
1. middleware.ts protects all routes except /login and /pay/*
2. No Firebase Admin SDK code is in any client component
   (files named page.tsx that have 'use client' directive)
3. Price is stored as paise in Firestore (×100)
4. Price is displayed as rupees to users (÷100)
5. /pay/[bookingId] does not expose RAZORPAY_KEY_SECRET

Show me the price conversion code in the bookings page.
Confirm it converts correctly both ways.

List any issues found. Fix them before proceeding to Phase 4.
```

---

### Verify Phase 4 (after mobile app)

```
Review the mobile app we have built.

Check:
1. useAuth.ts signs out admin role accounts with message
2. GPS permission is requested before starting — never assumed
3. workLog document is created at job START not job END
4. Payment screen: iOS uses Linking.openURL, Android uses RazorpayCheckout
5. Photos section only renders when delivery.released == true
6. Booking creation sets price: null (never sets a price)
7. Deep link handler exists in _layout.tsx for payment-success

Show me the payment handling code in booking/[id].tsx.
Confirm the iOS/Android split is exactly as described in SPEC.md.

List any issues found. Fix them.
```

---

### Final integration check

```
We have completed all phases. Do a final check across the entire codebase.

Check SPEC.md Section 21 (Known Constraints and Hard Rules) — all 14 rules.
For each rule, tell me:
1. Which file enforces this rule
2. Show the relevant code line or section

If any rule is not enforced, fix it now.

Also confirm:
- app.json has "scheme": "team24moments" for deep links
- All permissions in app.json match SPEC.md Section 10
- .gitignore excludes *.keystore and google-services.json
- No API keys are hardcoded anywhere in the codebase
  (all come from process.env or EXPO_PUBLIC_ variables)
- functions/src/index.ts exports all 5 Cloud Functions

After this check is complete, tell me what to do next to
deploy the Cloud Functions and submit to app stores.
```

---

## Quick Reference — Common Fixes

If Claude Code makes a mistake, use the exact correction prompt below:

### Fix: wrong price storage
```
STOP. You stored price in rupees but it must be in paise.
Re-read SPEC.md Section 12 paragraph "Razorpay amount — always in paise".
Fix every place in the codebase where price is written to or read from Firestore.
Show me the before and after for each fix.
```

### Fix: wrong payment platform check
```
STOP. The payment code is wrong for iOS/Android.
Re-read SPEC.md Section 10 "Payment screen — platform split (CRITICAL)".
iOS must NEVER use RazorpayCheckout SDK.
iOS must use Linking.openURL to the web payment page.
Show me the fixed code.
```

### Fix: client writing to payments collection
```
STOP. Client code must never write to the payments collection.
Re-read SPEC.md Section 21 Rule 1 and Section 7 security rules.
The payments collection has: allow write: if false
Remove all client-side writes to payments.
Payment status is only updated by Cloud Functions via webhook.
```

### Fix: Firebase Admin SDK in client component
```
STOP. Firebase Admin SDK cannot be used in client components.
Admin SDK is server-only (API routes, server components, middleware).
Move this code to an API route or server component.
The client should use the Firebase client SDK only.
```

### Fix: missing error states
```
This screen is missing error and empty states.
Every screen must have three states: loading, error, empty.
Add:
1. Loading: skeleton cards or ActivityIndicator
2. Error: message + retry button that calls refetch()
3. Empty: illustration placeholder + descriptive message + CTA
```
