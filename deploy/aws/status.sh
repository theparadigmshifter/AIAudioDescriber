#!/usr/bin/env bash
# Shows the app's web address, how many copies run, and whether /ping answers.
source "$(dirname "$0")/config.sh"
source "$(dirname "$0")/domain-lib.sh"
ARN="$(service_arn)"
[[ -n "$ARN" ]] || { echo "No service $SERVICE yet."; exit 0; }
aws ecs describe-services --cluster "$CLUSTER" --services "$ARN" \
  --query 'services[0].{status:status,running:runningCount,wanted:desiredCount,deployments:length(deployments)}' --output table
URL="$(aws ecs describe-express-gateway-service --service-arn "$ARN" \
  --query 'service.activeConfigurations[0].ingressPaths[0].endpoint' --output text 2>/dev/null || true)"
if [[ -n "$URL" && "$URL" != "None" ]]; then
  [[ "$URL" == http* ]] || URL="https://$URL"
  say "App address: $URL"
  printf 'health check: '; curl -s -m 10 "$URL/ping" || echo "(no answer yet: a new address can take a few minutes)"; echo
fi
DOMAIN="$(saved_domain)"
if [[ -n "$DOMAIN" ]]; then
  say "Your address: https://$DOMAIN"
  printf 'health check: '; curl -s -m 10 "https://$DOMAIN/ping" || echo "(no answer: bash deploy/aws/custom-domain.sh $DOMAIN)"; echo
fi
