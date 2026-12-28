# git rop

A video-sharing app for the web, Android and iOS, with its own name, mark and design.
React + TypeScript, Firebase (Auth, Firestore, Storage), GitHub Pages and Capacitor.

## Features

- Sign in with Google or email and password; password reset; unique `@username` and profile name
- Home feed with categories, Trending, Following, search for videos and people
- Watch page: speed, theater, mini player, fullscreen, captions, timestamp links, resume, autoplay, keyboard shortcuts (K J L M T F)
- Likes and dislikes, comments with replies, edit, pin and likes
- Clips: a vertical feed for portrait videos up to 3 minutes
- Channels with banner, videos, clips, playlists, posts and about; follow
- Library: history (pause or clear), watch later, liked, playlists (public, unlisted, private)
- Workshop: stats, edit, visibility and delete for your videos
- Notifications for comments and new followers (inside the app)
- Report, block, moderator queue, account deletion, light and dark themes

**Not included:** live streaming, ads and monetization, paid memberships, converting uploads into several
qualities, automatic captions, copyright matching, personalised recommendations, push notifications,
TV casting and offline downloads. Videos play in the format they were uploaded in: **MP4 (H.264 + AAC)** works everywhere.

## Cost

File storage needs Firebase's pay-as-you-go **Blaze** plan. It has a free allowance (for Storage, only in
`us-central1`, `us-east1` and `us-west1`), but video downloads add up quickly. **Set a budget alert** in Google Cloud
before sharing the site. A budget alert warns you; it does not stop charges.

## 1. Firebase (your Google Cloud project)

1. At <https://console.firebase.google.com> choose **Add project** and pick your Google Cloud project. Upgrade to Blaze.
2. **Authentication > Sign-in method:** enable **Google** and **Email/Password**.
3. **Firestore Database:** create it (production mode). **Storage:** create the default bucket.
4. **Project settings > Your apps** (use these exact IDs):
   - **Web** app. Copy its config values.
   - **Android** app, package `com.gitrop.app`. Add your signing key's SHA-1 (step 3), then download `google-services.json`.
   - **iOS** app, bundle ID `com.gitrop.app`. Download `GoogleService-Info.plist`.
5. **Google Auth Platform** in Google Cloud: set the app name and support email, and add `https://esara3918-jpg.github.io/Gitrop/#/privacy` and `.../#/terms` as the policy links.
6. **Authentication > Settings > Authorized domains:** add `esara3918-jpg.github.io` (needed for Google sign-in on the website), plus your own domain if you use one.

## 2. Turn on GitHub Pages

In the repository: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
The website is then published at <https://esara3918-jpg.github.io/Gitrop/> on every push to `main`.
Set `VITE_PUBLIC_URL=https://esara3918-jpg.github.io/Gitrop` in `FIREBASE_ENV` so share links point there.

## 3. Android signing key

Create it once, keep it private and keep a backup. It must never be committed.

```bash
keytool -genkeypair -keystore gitrop.keystore -alias gitrop -keyalg RSA -keysize 2048 -validity 10000
keytool -list -v -keystore gitrop.keystore -alias gitrop   # shows the SHA-1
base64 -w0 gitrop.keystore                                  # value for the secret (macOS: base64 -i gitrop.keystore)
```

## 4. GitHub settings (Settings > Secrets and variables > Actions)

| Kind | Name | Value |
|---|---|---|
| Variable | `FIREBASE_ENV` | the filled-in contents of `.env.example` |
| Secret | `GOOGLE_SERVICES_JSON` | contents of `google-services.json` |
| Secret | `GOOGLE_SERVICE_INFO_PLIST` | contents of `GoogleService-Info.plist` |
| Secret | `ANDROID_KEYSTORE_BASE64` | the base64 text from step 3 |
| Secret | `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| Secret | `FIREBASE_SERVICE_ACCOUNT` | optional: a service account key (JSON) with the Firebase Admin role, to deploy the database and storage rules automatically |

## 5. Builds (Actions tab)

| Workflow | Runs on | Download |
|---|---|---|
| **Web** | push to `main` | the website on GitHub Pages; also deploys Firebase rules if the service account secret is set |
| **Android APK** | push to `main`, `v*` tags, or *Run workflow* | `git-rop-apk` |
| **iOS IPA** | `v*` tags or *Run workflow* | `git-rop-ipa` (unsigned) |

The **IPA is unsigned**, so an iPhone will not install it as it is. Sign it with your own Apple ID using a tool such as
AltStore or Sideloadly, or join the Apple Developer Program to ship through TestFlight and the App Store.
The App Store also expects a privacy-friendly sign-in option (such as Sign in with Apple) next to Google sign-in,
which is not built in yet.

## Run it on your computer

Needs Node 24.

```bash
npm ci
cp .env.example .env       # fill it in
npm run dev
npx firebase deploy --only firestore,storage --project YOUR_PROJECT_ID   # after `npx firebase login`
```

The first deploy asks to let Storage rules read Firestore. Say yes. Firestore indexes take a few minutes to build.

To verify the security rules: `npm run test:rules` (needs Java 25).

## Make yourself a moderator

In Firestore, create the collection `admins` with a document whose ID is your user ID (Authentication > Users).
A **Reports** page then appears in the side menu.

## Before you open it to the public

- Review the starter terms and privacy text in `src/pages/More.tsx` and add a contact address.
- Have a plan for moderating uploads and handling copyright complaints.
- Turn on **App Check** to make scripted abuse harder.
