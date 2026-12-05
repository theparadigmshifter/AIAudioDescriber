#!/usr/bin/env bash
# When the app will not start: the reason ECS gives for the last stopped copy,
# the service's recent events and the app's last log lines.
source "$(dirname "$0")/config.sh"
ARN="$(service_arn)"; [[ -n "$ARN" ]] || { echo "No service." >&2; exit 1; }
say "Why the last copy stopped"
TASK="$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "$SERVICE" --desired-status STOPPED --query 'taskArns[0]' --output text)"
[[ "$TASK" != "None" ]] && aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" \
  --query 'tasks[0].{reason:stoppedReason,exit:containers[0].exitCode,detail:containers[0].reason}' --output table
say "Service events"
aws ecs describe-services --cluster "$CLUSTER" --services "$ARN" --query 'services[0].events[:8].[createdAt,message]' --output text
say "App log (last 15 min)"
aws logs tail "$LOG_GROUP" --since 15m --format short | tail -40
