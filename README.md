# Smart Mind Tutors — Phase 2 implementation package

This package extends the approved static website and includes the visual programmes cards and STEM. The website is not deployed. No actual inquiry has been stored, emailed or booked.

## Package structure
- `site/`: static website files. Open index.html or run a local HTTP server to preview.
- `supabase/migrations/`: SQL for the restricted inquiry database and write-only submission RPC.
- `supabase/functions/submit-inquiry/index.ts`: Deno Edge Function for server-side validation, CAPTCHA, rate limits, database writes and email notifications.
- `supabase/config.toml`: function configuration; anonymous form submissions require the function's own protections, not public database writes.
- `test-backend.mjs`: mocked backend integration tests (no real external requests).

## 1. Create the company-owned database
Create/log into your own project at https://supabase.com/dashboard. Keep ownership and billing under your control. Choose a project region appropriate to your customers and privacy obligations. Apply the migration in the project's SQL Editor (once, in a new project) or via the Supabase CLI. The inquiries table should have RLS enabled and no anon/authenticated grants. The Table Editor can show inquiries to authorized project administrators. Do not grant staff project-level access as a substitute for the application portal in Phase 4.

## 2. Configure email delivery
Create a Resend account at https://resend.com/ and verify a domain that you own. Create a sending-only API key. Use a verified sender address, such as Smart Mind Tutors <notifications@YOUR-VERIFIED-DOMAIN>. The Gmail addresses are the destination and reply-to addresses, not unverified sender addresses. Store these values as server-side secrets:
- RESEND_API_KEY
- INQUIRY_FROM_EMAIL
- INQUIRY_ADMIN_EMAIL = chukwukaegbuiwe@gmail.com

The parent confirmation has a fixed message, without the submitted personal details. The administrator receives the inquiry details. Email status records whether the provider accepted the send request, not whether an inbox delivered it. Failed/pending sends must be reviewed by admin; no automatic retry worker is implemented.

## 3. Configure anti-abuse and hosting
Create a Cloudflare Turnstile widget at https://www.cloudflare.com/products/turnstile/ for the actual website hostname. Add the Turnstile secret to Supabase Edge Function secrets. Create a long random server-only rate-limit HMAC secret. Configure:
- TURNSTILE_SECRET_KEY
- INQUIRY_RATE_SECRET
- INQUIRY_ALLOWED_ORIGINS (comma-separated exact HTTPS origin(s) for your deployed website; no paths/wildcards)
Supabase automatically provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in hosted functions; confirm availability. Never expose secrets or privileged keys in site files, previews, or chat.

## 4. Deploy the Edge Function
Deploy submit-inquiry in the same database project with JWT verification disabled for the intentionally public endpoint, as declared in config.toml. The endpoint accepts only configured origins, validated fields, server-verified CAPTCHA, and throttled writes. Database grants prevent direct public reads/writes. The SQL function serializes quota checks and uses a unique request ID for duplicate prevention. Verify permissions with anonymous and authenticated test clients. Test SQL migration in a non-production project before storing real data.
CLI workflow from this package after installing/authenticating the CLI:
  supabase link --project-ref YOUR_PROJECT_REF
  supabase db push
  supabase functions deploy submit-inquiry --no-verify-jwt
Set secrets through the Supabase dashboard or its documented secrets workflow. Do not commit secret .env files.

## 5. Connect the front end
In site/assets/js/config.js set only the public inquiry endpoint URL and the public Turnstile site key. Do not enter the Resend key, Turnstile secret, service role key or rate secret in this file. Host the site at the confirmed origin. The local/standalone preview is deliberately disconnected and never sends or saves an inquiry.

## 6. Calendly and WhatsApp
The supplied event link is integrated as https://calendly.com/chukwukaegbuiwe/curriculum-review-meeting (transient month filters omitted). Verify that the event is active, its consultation title, duration, availability, time zone and meeting method before launch. No booking was created. Both confirmed WhatsApp numbers appear in the floating menu and on Contact.

## 7. Production acceptance checklist
- Test submission with fictional guardian data; check database row and delivery to chukwukaegbuiwe@gmail.com and the designated test parent inbox.
- Test rejected invalid fields, missing consent, CAPTCHA failure, rate limits, duplicate requests and failure of email delivery.
- Confirm unauthorized users cannot read, modify or delete inquiries or execute the write RPC.
- Review data retention, access, privacy notice, sender domain, email provider settings and local laws before collecting real data. Set a deletion/retention schedule; rate-event rows older than 24 hours are purged on subsequent submissions; add scheduled cleanup and review if needed.
- Verify live Calendly booking availability and WhatsApp links; test desktop/tablet/mobile; confirm form's parent-facing feedback.
- Only then approve deployment. Booking events are handled in Calendly, not automatically synced into the inquiry database at this stage.

## Verification performed
All HTML local references and IDs were checked, JavaScript was syntax checked, the Edge Function ran against mocked services, and the ZIP archive was verified. Real Supabase migration, network calls, email delivery, Calendly behavior and visual browser rendering have not been verified. No real customer records were used.

Official documentation:
https://supabase.com/docs/guides/database/secure-data
https://supabase.com/docs/guides/functions/auth
https://resend.com/docs/dashboard/api-keys/permissions
https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
