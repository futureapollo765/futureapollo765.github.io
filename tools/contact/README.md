# Portfolio contact

The static site submits the visitor’s name, email, subject and message in a POST body. The destination lives in a private Google Apps Script project. Never commit an inbox address, private script ID, Google credentials or a test submission.

## Try it locally

Run `node tools/contact/preview.mjs` from the repository root and visit [Contact](http://127.0.0.1:8743/#contact). This loopback server substitutes a simulated inbox for each request, even if the site has a live endpoint. It sends no email. Add `--screening` to preview the optional consent control. The server also exposes a [plain text copy of the handler](http://127.0.0.1:8743/__source).

Run `node --test tools/test_*.mjs` to check translations and exercise the real handler against simulated Google services. The tests retain state between requests to cover retries, expiry, rate limits and outages.

For a phone check, type a draft, open Projects, then go Back. The draft should remain in place. Rotate with the message field focused and try a short landscape viewport with the keyboard open. The active field, the first invalid field on submit and the confirmation after a successful preview should each stay below the header. Tap **Write another message** and check that the empty name field is visible.

## Set up delivery

1. Under the dedicated portfolio account, create a private standalone [Apps Script project](https://script.google.com/). Replace the default function with [Code.gs](Code.gs) and save it. Keep the V8 runtime enabled.
2. In **Project Settings → Script Properties**, set `CONTACT_TO` to the dedicated inbox, set `DOT_ENABLED` to `false` and leave `DOT_TO` unset. Keep editor access private. The script records submission times in UTC and uses elapsed time for limits.
3. Under **Deploy → New deployment → Web app**, execute as the dedicated account and allow **Anyone**, including signed-out visitors. Review the [MailApp permission](https://developers.google.com/apps-script/reference/mail/mail-app) with the account owner. The handler needs permission to send email and has no code to read the inbox. Use the public web app URL ending in `/exec`. The editor URL and test deployment are private.
4. Check a signed-out empty POST first. An `invalid` response confirms that the handler is reachable without sending mail. In a private preview, submit a controlled test with permission. Confirm the browser follows the [Google redirect](https://developers.google.com/apps-script/guides/content) and shows the same reference as the email. Verify delivery in the inbox. Check the From name, signature and recipient before replying from the portfolio account. A visitor's address is unverified.
5. Put only the verified public URL into `endpoint` in [contact-config.js](../../contact-config.js). Publish the site and check `#contact` while signed out. For subsequent server changes, update the existing deployment to a new version. Saving the source alone does not change the live version.

To hide the form and its header link, clear `endpoint` and republish. When changing the public configuration, bump the version in the module URLs along the import chain from `index.html` through `app.js` and `contact.js` to `contact-config.js`. This keeps returning visitors who load the new HTML from reusing an older configuration. To stop incoming requests at the server, archive the deployment or clear `CONTACT_TO`. A public URL can be called outside the portfolio.

## Retries and privacy

- A random request ID identifies each draft. A matching confirmation is required before the browser clears it. Retrying the same submission reuses its ID in the open tab. Editing the contents starts a new submission.
- Script properties retain a timestamp, delivery state and fingerprints of the reply address and submission. The handler clears expired entries on subsequent requests after 24 hours. Message bodies stay out of application logs and properties.
- The handler limits requests to three accepted messages per submitted address per hour and six globally per minute. It also checks the available [mail quota](https://developers.google.com/apps-script/guides/services/quotas). The address is supplied by the visitor, so these limits can reduce abuse but cannot establish identity.
- The optional screening copy requires a verified private destination, `DOT_ENABLED=true`, the site's `offerScreening` switch and the visitor's opt-in. Validate the receiving account and its privacy settings before enabling it. The copy is separate from replies and includes the complete submission, time and reference. An old tab, no consent or low quota leaves delivery with Gmail alone. Disable the server switch first to stop copies immediately. No mailbox forwarding or scheduled tasks are installed by this code.
