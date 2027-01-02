# Bloom — Life, at your own pace (Launch candidate 6.0)

An original personal habit-tracking web app. This package includes the standalone interactive demo generator, a complete Firebase Hosting website, authentication integration, private Firestore tracker storage, owner access controls, and the deployment and verification files.

## Quick start

**View the website:** open the [GitHub Pages site](https://sanskruti16.github.io/Blooms-Website/) or serve the repository locally.

**Interactive preview:** open `Bloom-Launch-Interactive.html` in a modern browser and select **Explore interactive demo**. The demo has six editable default habits, zero check-ins, no saved goals, workouts, visions, photos, mood, sleep or journal entries, and a neutral Guest profile. No Google account or network connection is needed. Your edits save to this browser only; Profile → Reset demo data clears this demo's entries after confirmation. It uses its own browser storage namespace and does not modify any other Bloom version or Firebase data.

**Production source:** extract this ZIP. The `public/` directory is the hosted app, and `firebase.json` and `firestore.rules` define Hosting settings and access permissions. Do not upload only the standalone prototype if you want real Google sign-in or shared public availability.

## User experience
- Original animated morning, afternoon, evening and night landscape at the top; scene preview and pause options. Today’s habit progress controls the original flowers.
- A single daily, weekly, monthly check-in table; new phones start in Daily view, desktops in Weekly. The chosen view is remembered. Sticky habit names and contained scrolling in calendar views.
- Vision board with photo uploads and dashboard pins; workout log and day schedule; weekly, monthly, yearly analytics; hydration, sleep, mood, private journal, goals and progress postcard; routine suggestions.
- Mobile navigation, compact hero and responsive content, larger touch controls, full-width responsive forms, keyboard focus and Escape for the mobile drawer, light/dark themes, reduced-motion preference, adjustable desktop sidebar.
- The public landing page includes neutral starter data, a demo option, Google sign-in, brand icon, browser metadata and a standalone privacy information page. Removed features (focus timer, duplicate daily garden cards, daily rhythm and companion selector) remain removed.
- New cloud accounts start with the same six default habits and empty history. Existing cloud accounts and backup data are not reset or migrated. The actual user's display name is obtained from Google, not from the example.

Water and sleep goals are editable tracking preferences, not medical recommendations; the balance rings describe habit completion, not health.

## Publish independently with the existing Firebase project

Existing project: `bloom-sanskruti-2026`  
Existing configured Hosting URL: https://bloom-sanskruti-2026.firebaseapp.com/

This build is **not yet published**. Do not assume the live URL shows the new release.

1. Install a current supported Node.js version and Python 3 (for rebuilding the demo). Extract the ZIP and open a terminal from the `bloom-launch` folder.
2. Sign in to Firebase CLI using the authorized owner account:

   ```sh
   npx -y firebase-tools@latest login
   ```

3. In Firebase Console, verify that you selected the existing project, Google Authentication is enabled, the standard Firestore database in Mumbai exists, and Firebase Hosting is configured. Verify the owner identity in the supplied rules and the authentication support contact in `firebase.json`. Do not provision another database, change billing, or replace the data.
4. Run the local tests and the emulator rule tests before deploying the new release:

   ```sh
   npm test
   npm install --no-save firebase @firebase/rules-unit-testing
   npm run test:rules
   ```

   A Java version supported by Firebase emulators is required. The production access rules must never be replaced with unrestricted/public read-write rules. Test any change to rules on an emulator before deployment.
5. Review `public/privacy.html`, fill in a contact address intended for **public support**, and verify the actual retention/deletion process before accepting public users. Confirm Google OAuth consent screen, branding, privacy URL and publish status, if applicable.
6. When the checks are complete, deploy the app and corresponding access rules together:

   ```sh
   npm run deploy
   ```

   This deploys Hosting and Firestore rules to the existing project, not database records. To preview Hosting locally use `npm run preview`; the locally served production app points at the configured Firebase project unless you explicitly configure a test backend. The local demo at `/demo.html` never uses Firebase. Hosting preview URLs can also be public and can use real backend resources; use a dedicated test account and separate test project where appropriate.
7. Open the configured Hosting URL from desktop and mobile. Verify sign-in and sign-out, registration for a second verified Google account, private data isolation, owner-only member access management, revoke/restore, cross-device sync and photos. Verify that both redirected and popup Google sign-in work on mobile before sharing widely.

### Use your own domain

The website can remain on the Firebase-provided hostname or use a domain you control. In Firebase Hosting choose Add custom domain, follow the required DNS verification and configuration, add it in Authentication's authorized domains and configure the Google redirect URI. For a custom domain served by the same Firebase project, set the `authDomain` in `public/config.js` to that domain and configure its redirect handler so mobile browsers with restricted third-party storage can sign in. The default `firebaseapp.com` hostname is the recommended first smoke-test URL. Reference:
- https://firebase.google.com/docs/hosting/custom-domain
- https://firebase.google.com/docs/auth/web/redirect-best-practices
- https://firebase.google.com/docs/hosting/test-preview-deploy

The public Firebase client configuration is not a private credential. Do **not** place service-account keys, auth tokens or private credentials in the public folder. To target another project, change the SDK configuration, authorized domains, owner rule, auth configuration and CLI target.

## Tests and release status

```sh
npm test
python3 tools/build-prototype.py
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tools/browser-qa.py
```

All eight Node unit tests passed for this release, including clean initial data, no carryover of previous demo records, save/reset behavior, dashboard section ordering, tracker views, account access gating, rendered screens and backup compatibility. JavaScript syntax was checked. The backend and Firestore rules are unchanged byte for byte from Essentials; their prior emulator tests passed. The earlier Essentials and clean-start builds were interactively browser-tested, including narrow 320px/390px screens. The current browser connection was unavailable; updated responsive browser tests are included but were **not run for this release**. Live OAuth and cloud integration, Safari/iOS behavior, and actual production deployment are not verified. Use the included browser test and cross-account checklist before public launch.

## Operational considerations

Verified Google accounts can self-enroll. Owner-only account access actions are available in Manage access. The owner dashboard does not expose another member's tracker, but elevated Firebase administrators can access backend data. Review SECURITY.md. The app does not include advertising or analytics trackers. The privacy page describes the current technical design; the site owner must review its accuracy and specify a public support contact, retention and deletion policy before public release. Full cloud account deletion currently requires operator assistance, and may also require removing orphaned images; export excludes images. Monitor Authentication, Hosting and Firestore usage, plan quotas and abuse controls, consider App Check, and implement per-user storage/usage limits and account deletion before broad promotion. No billing plan changes or live account/database modifications were made.
