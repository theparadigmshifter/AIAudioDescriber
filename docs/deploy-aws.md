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

**About $60/month always on; about $25/month if you `stop.sh` it between test
sessions** (the address stays; only the running copy stops). No AWS credits
are assumed. Neon stays on its free tier; OpenAI/Anthropic are billed by them.

Four permission roles are created, each allowed only what it needs:

- **execution** role: fetch the image, write logs, read *only* the
  `aiaudiodescriber/production` secret;
- **infrastructure** role: lets ECS build the load balancer and scaling;
- **app** role: read/write/delete only `uploads/` and `thumbnails/` in the
  media bucket, which stays private;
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
   `claude/determined-planck-dwvwqs`, then **Code → Download ZIP**.
2. In the AWS console (Ohio), click the **CloudShell** icon (`>_`, top bar).
3. In CloudShell: **Actions → Upload file** → pick the ZIP.
4. Paste:

```bash
unzip -q -o AIAudioDescriber-*.zip && cd AIAudioDescriber-*/ && ls deploy/aws
```

(After each new code version, repeat this step with the new ZIP.)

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

## Everyday commands

| Command | What it does |
| --- | --- |
| `bash deploy/aws/deploy.sh` | Builds the latest code on the branch and switches over with no downtime |
| `bash deploy/aws/status.sh` | Address, copies running, health check |
| `bash deploy/aws/logs.sh 1h` | The app's log lines from the last hour |
| `bash deploy/aws/why.sh` | Why the app won't start (stop reason, events, last logs) |
| `bash deploy/aws/media-retention.sh` | Videos and thumbnails are deleted 90 days after upload (`show` lists the rule; another number changes it) |
| `bash deploy/aws/stop.sh` | Pause between test sessions (saves ~$35/month) |
| `bash deploy/aws/start.sh` | Start again (2–4 min) |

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
create your account the very first time); leave it there, the deploy expects it. Note: every tester can see and edit
every project in the app.

## Good to know

- **Media and thumbnails are safe across updates.** Uploads and speaker
  thumbnails are kept in the private S3 bucket; the server's own disk is
  wiped on every deploy and refills itself from S3 when something is asked
  for. (Thumbnails made before this change exist only on your old computer
  and won't come back.)
- **Media is kept 90 days.** S3 deletes each video and its thumbnails 90
  days after it was uploaded (counted from the upload, not from the last
  edit). The project, its transcript and its description script stay in the
  database; only the video and pictures go. Export what you need before then.
- **The address changes only if the service is deleted.** A custom domain can
  be added later.
- **Pausing**: `stop.sh` sets the copies to 0. The load balancer still costs
  ~$1/day. To remove everything, delete the service in the ECS console (Express
  Mode deletes its load balancer too), then the ECR repository and CodeBuild project.
