# R2 production setup

Firebase stays on Spark. The app already uses Cloudflare R2 for photos and films; no bucket currently exists. Storage provisioning and verification remain blocked on the studio's Cloudflare account and R2 activation.

## Account owner step

Sign in to the studio's Cloudflare account, open Storage & databases → R2 → Overview, and complete the R2 activation checkout yourself. R2 includes free monthly usage, but usage beyond that allowance is billable. This is a separate service from Firebase. Do not send payment details, passwords or secret access keys in chat.

Official references: [activation](https://developers.cloudflare.com/r2/get-started/), [pricing](https://developers.cloudflare.com/r2/pricing/).

## Prepared configuration

1. Create a Standard storage bucket named `team24moments-photos` in the default jurisdiction. The current server uses the default R2 endpoint; jurisdiction-specific buckets require an endpoint change first. Keep the bucket empty while configuring it.
2. In Settings → CORS Policy, paste the contents of `infra/cloudflare/r2-cors.production.json`. This is the Cloudflare dashboard format, not Wrangler's different JSON format. It permits production admin uploads and media reads; browser deletes go through the authenticated server. Preview/local origins are intentionally absent.
3. Create an R2 Object Read & Write token scoped only to this bucket, rather than an account-wide admin credential. Save the Access Key ID and Secret Access Key directly in Vercel's Production environment settings. The secret is displayed only when created.
4. Set all five server environment variables in Vercel:

| Variable | Value source |
| --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | Bucket-scoped token's access key ID |
| `R2_SECRET_ACCESS_KEY` | Bucket-scoped token's secret access key |
| `R2_BUCKET_NAME` | `team24moments-photos` |
| `R2_PUBLIC_URL` | Actual active delivery hostname, without a trailing slash |

5. The existing app delivers objects by direct public URL. A public delivery hostname means anyone possessing a file URL can retrieve that file; Firestore permissions do not protect that direct URL. Confirm that this access model matches the studio's delivery/privacy policy before uploading customer photos. For authenticated-only deliveries, keep public access disabled and implement private signed downloads first.
6. For the existing direct-link delivery model, connect an unused custom hostname, for example `media.team24momentsphotography.in`, to this bucket through R2 Custom Domains. Verify domain ownership and availability before changing DNS. Use the actual active hostname as `R2_PUBLIC_URL`. Cloudflare's `r2.dev` endpoint is rate-limited and intended for development, not production. Leave `r2.dev` access disabled when using the custom hostname.
7. Redeploy the existing Vercel production revision to apply the environment values. Keep the R2 credentials server-only; they must not be exposed as `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*` values.

Official references: [token scoping](https://developers.cloudflare.com/r2/api/tokens/), [browser CORS](https://developers.cloudflare.com/r2/buckets/cors/), [production domains](https://developers.cloudflare.com/r2/buckets/public-buckets/).

## Acceptance before enabling customer delivery

Use a disposable studio-owned test image, never customer data. Check authenticated signing, browser preflight and PUT from the production admin origin, exact downloaded bytes through the active delivery hostname, image/video headers, server-side deletion and anonymous signing rejection. Verify upload and save-to-phone on real Android/iPhone devices. Remove the test object afterwards. A successful presign response alone does not verify bucket permissions, CORS, DNS or actual upload/download.

The bucket has not been created and the prepared CORS policy has not been applied. No billing activation, DNS change or public-access change has been performed by this preparation.
