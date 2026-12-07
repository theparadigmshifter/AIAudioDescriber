# Renaming the GitHub repository to `narratecue` (owner's step-by-step)

Prepared Dec 7, 2026, at the owner's request. Cost: $0. Time: about 15 minutes. Start when **no pull request is open** and the home page shows the latest "Update N".

**What changes:** only the repository's name on GitHub. The app, its address (app.narratecue.com), the database, the files in S3 and the AWS names (`aiaudiodescriber-…`) stay as they are.

**Why the AWS step matters:** the service that builds the live app (CodeBuild project `aiaudiodescriber-image`, region Ohio / us-east-2) fetches the code using the repository's name. If it isn't updated, merges still work, but the live app may silently stop updating.

## 1. Rename on GitHub (2 minutes)
1. Open github.com/theparadigmshifter/AIAudioDescriber → **Settings** → **General**.
2. Under **Repository name**, type `narratecue` → **Rename**.
3. GitHub forwards the old address to the new one. Links in old messages keep working.

## 2. Point the live-app builder at the new name (5 minutes)
1. Sign in to the AWS console as yourself (not the app's user), region **US East (Ohio)**.
2. Open **CloudShell** (the `>_` icon at the top).
3. Paste this one command and press Enter:

```bash
aws codebuild update-project --region us-east-2 --name aiaudiodescriber-image --source "$(aws codebuild batch-get-projects --region us-east-2 --names aiaudiodescriber-image --query 'projects[0].source' --output json | sed 's#github.com/theparadigmshifter/AIAudioDescriber.git#github.com/theparadigmshifter/narratecue.git#')" --query project.source.location --output text
```

4. It should print `https://github.com/theparadigmshifter/narratecue.git`. If it prints an error, or still shows the old name, stop and send Claude a screenshot.

**Optional check that GitHub still lets AWS in:** in the console, open **Developer Tools → Settings → Connections** → `aiaudiodescriber-github`. It should say **Available**. If it says Pending, click **Update pending connection** and allow access to `narratecue`.

## 3. Start a fresh Claude session on the renamed repository (3 minutes)
1. In the Claude app, start a new session with the repository `theparadigmshifter/narratecue`. The current session's GitHub access is tied to the old name.
2. Tell Claude: "Repo renamed to narratecue. Follow docs/ops/repo-rename-narratecue.md step 4."

## 4. Claude finishes and checks (Claude, in the new session)
- Update `GITHUB_REPO` in `deploy/aws/config.sh` and the links in `docs/deploy-aws.md` to `theparadigmshifter/narratecue`.
- Set `RELEASE_UPDATE` to the new PR's number. Open, check and merge that PR.
- **Proof it works:** about 10 minutes after the merge, the home page shows the new "Update N". If it doesn't, check the CodeBuild project's build history (the latest build and its error) before anything else.
- Tell the code auditor agent's owner settings (GitHub access) about the new name if it stops reading the code.

## If something goes wrong
- **Undo:** rename the repository back to `AIAudioDescriber` on GitHub, then run step 2 again with the two names swapped. The app keeps running the whole time. Only new updates wait.
