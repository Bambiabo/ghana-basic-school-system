# Ghana Basic School System – Setup

Live site: https://ghana-basic-school-system.vercel.app
Frontend: `frontend/` (Next.js, deployed on Vercel). Data and logins: Firebase project `ghana-basic-school-3f56b`.

## School Configuration

- **School Name**: Vibrant Educational Complex (V.E.C)
- **Location**: Tromeso - Wenchi
- **Headmaster**: NIMOH EMMANUEL
- **Designated Admin Emails**:
  - `vibcokids@gmail.com`
  - `Bambiabo.tech@gmail.com`

### Class Structure & Management List
- **Nursery & KG**: Nursery, KG 1, KG 2
- **Basic 1 to 6**: Basic 1, Basic 2, Basic 3, Basic 4, Basic 5, Basic 6
- **Junior High**: JHS 1, JHS 2, JHS 3

### Subject Lists
- **Basic 1 to 6**:
  1. English Language
  2. Mathematics
  3. Science
  4. History
  5. Religious & Moral Education
  6. Asante Twi
  7. Computing
  8. Creative Arts

- **Nursery & KG**:
  1. Numeracy
  2. Literacy
  3. Creative Arts
  4. Our World Our People

### Grading & Assessment System
- **Assessment Weighting**:
  - Class Test, Exercise & Homework (Continuous Assessment): **30%**
  - Examination: **70%**
  - Total: **100%**

- **Grading Scale**:
  - `90 - 100`: **A** — Excellent
  - `80 - 89`:  **B** — Very Good
  - `70 - 79`:  **C** — Good
  - `60 - 69`:  **D** — Credit
  - `50 - 59`:  **E** — Pass
  - `0 - 49`:   **F** — Fail

---

## 1. Apply the database security rules (required)

1. Open https://console.firebase.google.com → project **ghana-basic-school-3f56b**.
2. Go to **Firestore Database → Rules**.
3. Replace everything with the contents of `firestore.rules` in this repo and click **Publish**.

## 2. Make sure the admin profile is in the new format (do this before step 1)

Staff profiles live at `users/{uid}`. Accounts matching designated admin emails (`vibcokids@gmail.com`, `Bambiabo.tech@gmail.com`) are automatically recognized as approved admins.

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

- New accounts register as **pending teachers** and cannot log in until the admin approves them (unless registering with a designated admin email).
- Only **admins** can open the Admin Panel, approve/revoke/delete staff, download backups and delete students.
- Revoked accounts are signed out and blocked.
- Roles: **teacher**, **bursar** (can manage school fees) and **admin**. The admin sets roles in the Admin Panel.

## School fees

- **Fee Structure** (admin only): set fee items (Tuition, PTA, Feeding, ...) per class, per term and academic year.
- **Students & Balances**: see what each student owes, record payments, add arrears or discounts,
  send SMS reminders to guardians and export a CSV.
- **Payments**: every payment gets a receipt number and printable receipt. Payments cannot be deleted;
  an admin can void one with a reason, which keeps a full audit trail.
