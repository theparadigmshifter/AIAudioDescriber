#!/usr/bin/env bash
# Switches the live service to an image, with no downtime. CodeBuild runs this
# after every build (so a merge into main goes live by itself); deploy.sh
# --no-build runs it with the last image. Usage: bash deploy/aws/rollout.sh <image>
source "$(dirname "$0")/config.sh"
source "$(dirname "$0")/domain-lib.sh"

IMAGE="${1:?Usage: rollout.sh <image>}"
ARN="$(service_arn)"
if [[ -z "$ARN" ]]; then
  echo "No service yet, so nothing to switch (first launch: bash deploy/aws/create-service.sh). Image kept: $IMAGE"
  exit 0
fi

say "Switching $SERVICE to $IMAGE"
aws ecs update-express-gateway-service --service-arn "$ARN" \
  --primary-container "$(container_json "$IMAGE")" --query service.serviceArn --output text
say "Waiting for the new version to take over (3-8 min)"
if ! aws ecs wait services-stable --cluster "$CLUSTER" --services "$ARN"; then
  bash "$(dirname "$0")/why.sh" || true
  exit 1
fi
echo "Live: $IMAGE"

# Your own address (custom-domain.sh): AWS says releases leave it alone; check anyway.
DOMAIN="$(saved_domain)"
if [[ -n "$DOMAIN" ]]; then
  say "Checking $DOMAIN is still attached"
  attach_domain "$DOMAIN" && echo "ok" || echo "WARNING: $DOMAIN isn't attached; run bash deploy/aws/custom-domain.sh $DOMAIN"
fi
