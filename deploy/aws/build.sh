#!/usr/bin/env bash
# Builds the app from GitHub (branch main) in CodeBuild, stores the image in
# ECR and, if the app is already running, switches it to the new version.
# A merge into main does the same by itself. Takes about 12-20 minutes.
# Usage: bash deploy/aws/build.sh
source "$(dirname "$0")/config.sh"

say "Building branch $BRANCH (CodeBuild project $BUILD_PROJECT)"
BUILD_ID="$(aws codebuild start-build --project-name "$BUILD_PROJECT" --source-version "$BRANCH" --query build.id --output text)"
echo "build: $BUILD_ID"
echo "watch it live: https://${AWS_REGION}.console.aws.amazon.com/codesuite/codebuild/projects/${BUILD_PROJECT}/history?region=${AWS_REGION}"

while :; do
  read -r STATUS PHASE < <(aws codebuild batch-get-builds --ids "$BUILD_ID" --query 'builds[0].[buildStatus,currentPhase]' --output text)
  printf '  %s  %s / %s\n' "$(date +%H:%M:%S)" "$STATUS" "$PHASE"
  [[ "$STATUS" != "IN_PROGRESS" ]] && break
  sleep 20
done

if [[ "$STATUS" != "SUCCEEDED" ]]; then
  say "Build $STATUS. Last 60 log lines:"
  STREAM="$(aws codebuild batch-get-builds --ids "$BUILD_ID" --query 'builds[0].logs.streamName' --output text)"
  aws logs get-log-events --log-group-name "/codebuild/${BUILD_PROJECT}" --log-stream-name "$STREAM" \
    --limit 60 --query 'events[].message' --output text | tr '\t' '\n'
  exit 1
fi

COMMIT="$(aws codebuild batch-get-builds --ids "$BUILD_ID" --query 'builds[0].resolvedSourceVersion' --output text)"
IMAGE="${REPO_URI}:${COMMIT:0:12}"
echo "$IMAGE" > "$LAST_IMAGE_FILE"
say "Image ready: $IMAGE"
echo "If this is the first launch: bash deploy/aws/create-service.sh"
