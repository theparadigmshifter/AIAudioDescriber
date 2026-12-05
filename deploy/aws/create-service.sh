#!/usr/bin/env bash
# First launch: creates the ECS Express Mode service (load balancer, HTTPS
# address, health checks) from the image build.sh made. Takes ~5-10 minutes.
# Usage: bash deploy/aws/create-service.sh
source "$(dirname "$0")/config.sh"

[[ -s "$LAST_IMAGE_FILE" ]] || { echo "No image yet: run bash deploy/aws/build.sh first." >&2; exit 1; }
IMAGE="$(cat "$LAST_IMAGE_FILE")"
if [[ -n "$(service_arn)" ]]; then echo "The service already exists; use bash deploy/aws/deploy.sh" >&2; exit 1; fi

say "Creating service $SERVICE with $IMAGE (1 vCPU, 2 GB, ARM, one copy)"
echo "settings from $SECRET_NAME: ${SECRET_KEYS[*]} ${EXTRA_SECRET_KEYS[*]}"
ARN="$(aws ecs create-express-gateway-service \
  --service-name "$SERVICE" \
  --execution-role-arn "$(role_arn "$EXEC_ROLE")" \
  --infrastructure-role-arn "$(role_arn "$INFRA_ROLE")" \
  --task-role-arn "$(role_arn "$TASK_ROLE")" \
  --primary-container "$(container_json "$IMAGE")" \
  --cpu 1024 --memory 2048 --cpu-architecture ARM64 \
  --health-check-path /ping \
  --scaling-target minTaskCount=1,maxTaskCount=1 \
  --query service.serviceArn --output text)"
echo "service: $ARN"

say "Waiting for the first copy to start and pass its health check (5-10 min)"
if ! aws ecs wait services-stable --cluster "$CLUSTER" --services "$ARN"; then
  bash "$(dirname "$0")/why.sh"; exit 1
fi
bash "$(dirname "$0")/status.sh"
