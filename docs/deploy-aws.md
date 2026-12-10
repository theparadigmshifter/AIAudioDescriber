# Putting AIAudioDescriber online (AWS ECS Express Mode)

Plain-language guide for the owner. You click in the AWS console for two
set-up steps, then paste short commands into **AWS CloudShell** (a terminal
inside the AWS website, already signed in as you). Everything runs in
**Ohio (us-east-2)**, next to the database (Neon) and the media bucket.

## What gets built

| Piece | What it is | Rough cost |
| --- | --- | --- |
| ECR repository `aiaudiodescriber` | Stores the app's packaged "image" (last 10 kept) | cents |
| CodeBuild project `aiaudiodescriber-image` | Builds that image from GitHub when you run `build.sh` | ~$0.15 a build (~10 minutes) |
| ECS Express Mode service `aiaudiodescriber` | Runs the app: one copy, 1 vCPU, 2 GB, ARM (Graviton) | ~$29/month always on |
| Load balancer + HTTPS certificate (made by Express Mode) | The public `https://…` address | ~$18/month + ~$11 for public IP addresses |
| CloudWatch logs (30 days) | The app's log lines | ~$1–2 |
| Amazon Transcribe | Turns each upload's speech into the script's lines | $0.006–0.024 a minute of programme (≤ $0.36 for 15 min); 60 free minutes a month in your first year |

**About $60/month always on; about $25/month if you `stop.sh` it between test
sessions** (the address stays; only the running copy stops). No AWS credits
are assumed. Neon stays on its free tier; OpenAI/Anthropic are billed by them.

Four permission roles are created, each allowed only what it needs:

- **execution** role: fetch the image, write logs, read *only* the
  `aiaudiodescriber/production` secret;
- **infrastructure** role: lets ECS build the load balancer and scaling;
- **app** role: read/write/delete only `uploads/`, `thumbnails/` and
  `transcripts/` in the media bucket, which stays private, and run Amazon
  Transcribe jobs;
- **codebuild** role: read the GitHub connection and push to the one image repository.

## One-time set-up

### 1. Connect AWS to GitHub (console, ~2 min)

1. In the AWS console (region **Ohio**), search for **CodeBuild**. In the left menu,
   open **Settings → Connections**.
2. **Create connection** → provider **GitHub** → name it `aiaudiodescriber-github`
   → **Connect to GitHub** → **Install a new app** → choose only the
   `AIAudioDescriber` repository → **Connect**.
3. The status must read **Available**. Copy its **ARN** (starts with
   `arn:aws:codeconnections:us-east-2:`). An ARN is a name, not a password, so
   it is safe to paste into chat.

### 2. Add the app's settings to the secret (console)

Open **Secrets Manager → `aiaudiodescriber/production` → Retrieve secret value
→ Edit**. You already added `DATABASE_URL`. Add these rows (key = exact
name on the left):

| Key | Value |
| --- | --- |
| `DATABASE_URL` | already there (Neon, pooled) |
| `SESSION_SECRET` | 48+ random characters. In CloudShell run `openssl rand -base64 48` and copy the line it prints |
| `OPENAI_API_KEY` | your OpenAI key (transcription) |
| `ANTHROPIC_API_KEY` | your Anthropic key (descriptions) |
| `AIAD_OWNER_USERNAME` | your sign-in name: 3–40 letters, digits, `.`, `_` or `-` |
| `AIAD_OWNER_PASSWORD` | at least 12 characters. It is used only the first time, to create your account |
| `GEMINI_API_KEY` | optional (see "Optional settings" below) |

**Save.** Never paste these values into chat. The scripts never read them:
AWS hands them straight to the app when it starts. If a key is missing, AWS
refuses to start the app and names the missing key (`why.sh` shows it).

### 3. Get the scripts into CloudShell

The repository is private, so CloudShell cannot download it directly:

1. On GitHub, open the repository, switch to the branch
   `main`, then **Code → Download ZIP** (or open
   `https://github.com/theparadigmshifter/AIAudioDescriber/archive/refs/heads/main.zip`
   while signed in to GitHub).
2. In the AWS console (Ohio), click the **CloudShell** icon (`>_`, top bar).
3. In CloudShell: **Actions → Upload file** → pick the ZIP.
4. Paste:

```bash
cd ~ && rm -rf AIAudioDescriber-*/ && unzip -q -o "$(ls -t AIAudioDescriber-*.zip | head -1)" && rm -f AIAudioDescriber-*.zip && cd AIAudioDescriber-*/ && ls deploy/aws
```

This unpacks only the newest ZIP, so an earlier upload (or a browser
copy named `… (2).zip`) can't confuse it, then deletes them all.

You only need a fresh ZIP when the **scripts** change (I'll say so). New
app versions don't need one: they ship by themselves (below).

### 4. Run set-up, build, launch

```bash
bash deploy/aws/setup.sh PASTE-THE-CONNECTION-ARN-HERE
```

```bash
bash deploy/aws/build.sh
```

```bash
bash deploy/aws/create-service.sh
```

`setup.sh` is safe to run again. `build.sh` takes ~8–12 minutes, and
`create-service.sh` takes ~5–10. The last lines show the app's address
(`https://….ecs.us-east-2.on.aws`) and `health check: ok`. Open the address
and sign in with `AIAD_OWNER_USERNAME` / `AIAD_OWNER_PASSWORD`.

## Shipping a new version: just merge

Every push to `main` builds the app and switches the live site over to it,
with no downtime, about 15–20 minutes later. In practice:

1. I work on my own branch and open a **pull request** when something is ready.
2. You look at it on GitHub and click **Merge pull request**. That click is
   the release; nothing reaches `main` (or your testers) without it.
3. Watch progress in the console under **CodeBuild → aiaudiodescriber-image →
   Build history**, or run `bash deploy/aws/status.sh` afterwards.

If a build fails, the live site keeps the previous version. If the new
version fails its health check, ECS keeps the old one running and the build
shows as failed; `bash deploy/aws/why.sh` says why.

## Everyday commands

| Command | What it does |
| --- | --- |
| `bash deploy/aws/deploy.sh` | Builds `main` and switches over by hand (normally a merge does this) |
| `bash deploy/aws/status.sh` | Address, copies running, health check |
| `bash deploy/aws/logs.sh 1h` | The app's log lines from the last hour |
| `bash deploy/aws/why.sh` | Why the app won't start (stop reason, events, last logs) |
| `bash deploy/aws/alerts.sh you@example.com` | Email you when the app hits a server error or a job fails (click "Confirm subscription" in AWS's email; `show` lists it; about 40 cents a month) |
| `bash deploy/aws/malware-scan.sh` | Switch on AWS's virus check for new uploads (GuardDuty Malware Protection for S3). The app waits for each file's result and blocks a file that fails. `show` lists it, `off` switches the app's check off. About 9 cents per GB scanned; the first 1 GB and 1,000 files a month are free for 12 months |
| `bash deploy/aws/media-retention.sh` | Videos and thumbnails are deleted 90 days after upload (`show` lists the rule; another number changes it) |
| `bash deploy/aws/custom-domain.sh app.yourstudio.com` | Put the app on your own address (see below); safe to re-run |
| `bash deploy/aws/stop.sh` | Pause between test sessions (saves ~$35/month) |
| `bash deploy/aws/start.sh` | Start again (2–4 min) |
| `bash deploy/aws/auto-sleep.sh` | Automatic pause: the app switches itself off after 1 hour with no signed-in use and no job running, and wakes when someone opens it (the first visit sees a 503 page; refresh after about 3 minutes). `show` lists it, `off` stops it. About 20 cents a month |

CloudShell keeps your home folder between visits, so next time just
`cd AIAudioDescriber-*/` first.

### Optional settings

Gemini descriptions: add `GEMINI_API_KEY` to the secret, then:

```bash
AIAD_EXTRA_SECRET_KEYS="GEMINI_API_KEY" bash deploy/aws/deploy.sh --no-build
```

### Adding testers

Sign in as the owner and click **Testers** (bottom-right, next to Sign out).
Type a sign-in name and click **Add tester**: the app makes a strong password
and shows it **once**. Send it to them privately. From the same page you can
give a tester a **New password** or **Remove** them; either signs them out at
once. Testers don't see the Testers link.

Change **your own** password at the bottom of the same page. After that, the
`AIAD_OWNER_PASSWORD` in the secret no longer matters (it is used only to
create your account the very first time); leave it there, the deploy expects it.

**Projects are private.** Each tester sees and opens only the projects they
uploaded. You see everyone's, each card marked "By <name>". Projects from
before this change are yours. Removing a tester moves their projects to you,
so no work is lost. Only you can change the shared Settings.

## Your own web address (custom domain)

Optional: `app.yourstudio.com` instead of the long `…on.aws` address, which
keeps working too. Costs only the domain itself (~$10–13/year for a `.com`);
the certificate (the padlock) is free and renews itself.

1. **Buy a domain** at a registrar. Cloudflare Registrar sells at cost
   (~$10.50/year for `.com`) if you let Cloudflare hold the domain's DNS
   settings; Porkbun is about $1/year more and lets you keep them anywhere.
2. **Run set-up again** once (it lets automatic releases keep the domain
   attached), from a fresh ZIP: `bash deploy/aws/setup.sh <connection ARN>`.
3. **In CloudShell:**

```bash
bash deploy/aws/custom-domain.sh app.yourstudio.com
```

   It prints two records. Add both at your registrar under **DNS**, type
   `CNAME`. On Cloudflare, click the orange cloud so it turns grey (**DNS only**)
   *before* you save; otherwise it refuses the record ("not allowed for a
   proxied record").
   Keep the first record forever: the certificate renews with it.
4. **Wait 5–30 minutes**, then run the same line again. It attaches the
   domain and ends with `health check: ok. Your app is at https://…`.

`status.sh` shows both addresses. Every release checks the domain is still
attached and re-attaches it if not.

## Good to know

- **Transcription uses Amazon Transcribe** (since the release that added it).
  It reads the private video straight from the bucket, detects the language
  by itself, labels who is speaking (SPEAKER_1, SPEAKER_2…) and times each
  line to the hundredth of a second. Its working files go in `transcripts/`
  and are deleted as soon as they're read (S3 removes any leftovers after a
  day). **Once, after merging that release:** from a fresh ZIP, run
  `bash deploy/aws/setup.sh <connection ARN>` (gives the app permission) and
  `bash deploy/aws/media-retention.sh` (adds the one-day clean-up rule).
  If a transcription fails, the Library card says why and offers **Try again**.

- **Media and thumbnails are safe across updates.** Uploads and speaker
  thumbnails are kept in the private S3 bucket; the server's own disk is
  wiped on every deploy and refills itself from S3 when something is asked
  for. (Thumbnails made before this change exist only on your old computer
  and won't come back.)
- **Media is kept 90 days.** S3 deletes each video and its thumbnails 90
  days after it was uploaded (counted from the upload, not from the last
  edit). The project, its transcript and its description script stay in the
  database; only the video and pictures go. Export what you need before then.
- **The `…on.aws` address changes only if the service is deleted.** Your own
  domain (above) would then need `custom-domain.sh` run again.
- **Pausing**: `stop.sh` sets the copies to 0. The load balancer still costs
  ~$1/day. To remove everything, delete the service in the ECS console (Express
  Mode deletes its load balancer too), then the ECR repository and CodeBuild project.
