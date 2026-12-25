# Connecting the LC Semester Planning dashboard to a Google Sheet

About 10 minutes, done once.

## 1. Create the Sheet
1. Sign in with the Google account that should own this data (e.g. the MC HAKI account).
2. Go to sheets.new.
3. Name it **LC Semester Planning 25.26**.

## 2. Add the script
1. In the Sheet: **Extensions → Apps Script**.
2. Delete everything in the editor, then paste the full contents of `backend/Code.gs` from this repo.
3. Click the save icon. Name the project **LC Semester Planning backend** if asked.

## 3. Run setup once
1. In the function dropdown at the top (next to Debug), choose **setup**, then click **Run**.
2. Google asks for permission: **Review permissions → pick your account → Advanced → Go to LC Semester Planning backend (unsafe) → Allow**.
   ("Unsafe" only means Google hasn't reviewed a script you wrote yourself. It only touches this one Sheet.)
3. Go back to the Sheet. You now have four tabs: Config, Passwords, Sections, Feedback.

## 4. Set the passwords
1. **Config** tab: replace `change-me-mc` with the MC/coach password.
2. **Passwords** tab: change each LC's password (placeholders are filled in so nothing breaks — e.g. Casablanca's is `casablanca2526`).
3. Leave **deadline** empty for now. When you set one, use the form `2027-01-15 23:59`.

## 5. Deploy
1. In Apps Script: **Deploy → New deployment**.
2. Click the gear next to "Select type" → **Web app**.
3. Execute as: **Me**. Who has access: **Anyone**.
4. Click **Deploy**, then copy the **Web app URL** (it ends in `/exec`).
5. Send that URL to Claude, who pastes it into `sync.js` and the site goes live-synced for every LC.

## Later
- **Change a password or the deadline:** edit the Config or Passwords tab. No redeploy needed.
- **Change the script:** paste the new code, then **Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy**. The URL stays the same.
- **Log everyone out:** change the `secret` value in Config.
- **Never share the Sheet publicly.** It holds every LC's planning data and all the passwords.
- **The MC view:** sign in on the site with the MC password to pick any LC and see its answers (view-only, plus a feedback box per module once that's wired up on your end if you want it).
