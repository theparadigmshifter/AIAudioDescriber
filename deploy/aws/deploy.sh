#!/usr/bin/env bash
# Ships the latest code: builds a new image, then rolls the service over to it
# with no downtime. Usage: bash deploy/aws/deploy.sh   (--no-build reuses the last image)
source "$(dirname "$0")/config.sh"

[[ "${1:-}" == "--no-build" ]] || bash "$(dirname "$0")/build.sh"
IMAGE="$(cat "$LAST_IMAGE_FILE")"
ARN="$(service_arn)"
[[ -n "$ARN" ]] || { echo "No service yet: run bash deploy/aws/create-service.sh" >&2; exit 1; }

say "Updating $SERVICE to $IMAGE"
aws ecs update-express-gateway-service --service-arn "$ARN" \
  --primary-container "$(container_json "$IMAGE")" --query service.serviceArn --output text
say "Waiting for the new version to take over (3-8 min)"
if ! aws ecs wait services-stable --cluster "$CLUSTER" --services "$ARN"; then
  bash "$(dirname "$0")/why.sh"; exit 1
fi
bash "$(dirname "$0")/status.sh"
