#!/usr/bin/env bash
# Pauses the app (no running copies) to save compute cost between test
# sessions. The load balancer and address stay, so they still cost ~$1/day.
# Projects stay in the database and media in S3. Start again: bash deploy/aws/start.sh
source "$(dirname "$0")/config.sh"
ARN="$(service_arn)"; [[ -n "$ARN" ]] || { echo "No service." >&2; exit 1; }
aws application-autoscaling register-scalable-target --service-namespace ecs --scalable-dimension ecs:service:DesiredCount \
  --resource-id "service/${CLUSTER}/${SERVICE}" --min-capacity 0 --max-capacity 0
aws ecs update-service --cluster "$CLUSTER" --service "$ARN" --desired-count 0 --query service.desiredCount --output text
say "Stopped (0 copies)."
