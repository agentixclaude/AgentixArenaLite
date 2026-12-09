# Set up sign-in (Supabase + Google)

Do these once. Sign-in stays off (preview mode) until step 5 is done.

## 1. Create the Supabase project
Go to supabase.com, create a new project, and wait for it to finish starting. Then open **Settings → API** and keep two values: the **Project URL** and the **anon public key**.

## 2. Turn on Google and email links
In Supabase, open **Authentication → Providers**.
- **Email**: on (this is the magic link).
- **Google**: on. It asks for a Client ID and Secret; you get them in step 3.

## 3. Create a Google Cloud OAuth client
In Google Cloud Console, create a project (or reuse one), then:
1. **OAuth consent screen**: user type **External**, publishing status **In production**. Leave the app unverified. Scopes: `email` and `profile`. Later the app also asks for `drive.readonly`, only when someone first opens the Library and taps Connect Drive. (Google will show "Google hasn't verified this app" at that point; they click Advanced, then Go to Agentix Arena. There is a 100-user lifetime cap for that permission, which is fine for a team.)
2. **Credentials → Create credentials → OAuth client ID → Web application.**
3. Under **Authorized redirect URIs** add the callback shown on Supabase's Google provider page (it looks like `https://<your-project>.supabase.co/auth/v1/callback`).
4. Copy the Client ID and Secret into Supabase's Google provider and save.
5. **APIs & Services → Library**: enable the **Google Drive API** (and the **Google Sheets API** for the refresh script). Do this in the Cloud project of this web client and in the project of the desktop client used by `scripts/refresh-library.mjs`, if that is a different project. Without it the Library shows "Couldn't reach Google Drive".

## 4. Add the redirect URLs
In Supabase, **Authentication → URL Configuration → Redirect URLs**, add all three:
- `https://agentix-arena-lite-git-reboot-step2-soaring-media.vercel.app/**`
- `http://localhost:5174/**`
- `https://agentix-arena-lite.vercel.app/**`

## 5. Put the keys into Vercel (Preview only)
In the Vercel project, **Settings → Environment Variables**. Add each one for the **Preview** environment only (not Production, not Development):
- `VITE_SUPABASE_URL` (the Project URL from step 1)
- `VITE_SUPABASE_ANON_KEY` (the anon public key from step 1)
- `VITE_LIBRARY_DRIVE_ID` (`<shared drive id>`: the id of the team Shared Drive)
- `PEXELS_API_KEY`
- `PIXABAY_API_KEY`

Keep **Automatically expose System Environment Variables** turned on (Project → Settings → Environment Variables): the preview-mode bypass relies on `VITE_VERCEL_ENV` to stay off in production.

Then redeploy the preview. `.env.example` lists the same names (plus `VITE_TEAM_ONLY`) for local use; copy it to `.env.local` and fill it in.

## 6. Mark the app Trusted (Workspace admin)
In the Google Admin console: **Security → Access and data control → API controls → App access control**. Add the OAuth client from step 3 and mark it **Trusted** for both `ugenticai.com` and `soaringmedia.in`, so team accounts are never blocked from giving Drive read-only access.

## Turn team-only on later
Right now any Google account or email link can sign in. To limit it to the team:
1. In Vercel, set `VITE_TEAM_ONLY=true` and redeploy.
2. In the Supabase SQL editor, run `supabase/team-only.sql`.
3. In Supabase, **Authentication → Hooks → Before User Created**, choose `public.team_only_before_user_created` and enable it.
4. To let a specific outside person in, add their email to the `public.team_invites` table (and to `VITE_PRO_INVITES`).

Turn it back off by setting `VITE_TEAM_ONLY=false` and disabling the hook.
