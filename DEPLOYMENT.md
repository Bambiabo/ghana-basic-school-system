# Admission Number Release

Student admissions now use the school's configured short name as a code. Vibrant Educational Complex currently generates values such as `VEC/2026/0001`. The sequence is atomic, restarts by admission year, and issued number allocations remain after a student record is deleted.

## Live release prerequisites

1. Confirm the Vercel project is connected to this repository's `main` branch, with `frontend` as its root directory.
2. In GitHub repository settings, add an Actions secret named `FIREBASE_SERVICE_ACCOUNT`. Its value must be the JSON for a service account in Firebase project `ghana-basic-school-3f56b` with permission to deploy Firestore Security Rules (for example, `Firebase Rules Admin`).
3. Do not put service account JSON in source control, deployment logs, or chat.
4. Merge the reviewed release pull request into `main`. Vercel should build and publish the frontend from its configured production branch.
5. In GitHub Actions, run **Deploy Firestore rules**, select `yes` to confirm production, and verify the run succeeds. The workflow publishes only `firestore.rules`; it does not migrate or modify Firestore documents.

If the GitHub secret is absent, the rules workflow will fail authentication and will not publish rules. Never work around this by weakening the admission allocation rules.
