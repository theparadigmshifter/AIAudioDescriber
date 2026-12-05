#!/usr/bin/env bash
# Starts the app again after stop.sh (one copy). Takes 2-4 minutes.
source "$(dirname "$0")/config.sh"
ARN="$(service_arn)"; [[ -n "$ARN" ]] || { echo "No service." >&2; exit 1; }
aws application-autoscaling register-scalable-target --service-namespace ecs --scalable-dimension ecs:service:DesiredCount \
  --resource-id "service/${CLUSTER}/${SERVICE}" --min-capacity 1 --max-capacity 1
aws ecs update-service --cluster "$CLUSTER" --service "$ARN" --desired-count 1 --query service.desiredCount --output text
say "Starting; waiting until it is healthy"
aws ecs wait services-stable --cluster "$CLUSTER" --services "$ARN"
bash "$(dirname "$0")/status.sh"
