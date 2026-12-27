# Ghana Basic School System – Setup

Live site: https://ghana-basic-school-system.vercel.app
Frontend: `frontend/` (Next.js, deployed on Vercel). Data and logins: Firebase project `ghana-basic-school-3f56b`.

## 1. Apply the database security rules (required)

1. Open https://console.firebase.google.com → project **ghana-basic-school-3f56b**.
2. Go to **Firestore Database → Rules**.
3. Replace everything with the contents of `firestore.rules` in this repo and click **Publish**.

## 2. Make sure the admin profile is in the new format (do this before step 1)

Staff profiles must now live at `users/{uid}`.

1. Go to **Authentication → Users** and copy the admin's **User UID**.
2. Go to **Firestore Database → Data → users**.
3. If there is no document whose ID equals that UID, click **Add document**, set the
   Document ID to the UID, and add these string fields:
   `uid` = the UID, `name`, `email`, `role` = `admin`, `status` = `approved`.
4. Delete the admin's old profile document (the one with a random ID).

Other staff with old-format profiles are moved automatically when the admin
approves or revokes them in the Admin Panel.

## 3. Password reset emails

"Forgot Password" uses Firebase's built-in reset email. Optionally customise the
sender name and template under **Authentication → Templates → Password reset**.

## How access works

- New accounts register as **pending teachers** and cannot log in until the admin approves them.
- Only **admins** can open the Admin Panel, approve/revoke/delete staff, download backups and delete students.
- Revoked accounts are signed out and blocked.
