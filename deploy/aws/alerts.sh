#!/usr/bin/env bash
# Emails you when the app writes an [ALERT] line (a server error, or a job that
# failed or timed out; see alert() in server/security/errors.ts). Safe to re-run.
#
#   bash deploy/aws/alerts.sh you@example.com   set up (then click "Confirm subscription" in the email AWS sends)
#   bash deploy/aws/alerts.sh show              only show what is set up
#
# Pieces: a log filter that counts [ALERT] lines, an alarm when there is at
# least one in 5 minutes, and an email topic. About 40 cents a month.
source "$(dirname "$0")/config.sh"

TOPIC_NAME="${APP}-alerts"
FILTER_NAME="${APP}-alert-lines"
NAMESPACE="NarrateCue"
METRIC="AlertLines"
ALARM_NAME="${APP}-alert-lines"

show() {
  say "Alarm"
  aws cloudwatch describe-alarms --alarm-names "$ALARM_NAME" \
    --query 'MetricAlarms[].{state:StateValue,since:StateUpdatedTimestamp}' --output table
  say "Who gets the email"
  local arn; arn="$(aws sns list-topics --query "Topics[?ends_with(TopicArn, ':${TOPIC_NAME}')].TopicArn | [0]" --output text)"
  if [[ "$arn" == "None" || -z "$arn" ]]; then echo "  (no topic yet)"; return; fi
  aws sns list-subscriptions-by-topic --topic-arn "$arn" \
    --query 'Subscriptions[].{email:Endpoint,status:SubscriptionArn}' --output table
  echo "  A status of PendingConfirmation means the email's link wasn't clicked yet."
}

if [[ "${1:-}" == "show" ]]; then show; exit 0; fi
EMAIL="${1:-}"
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { echo "Usage: bash deploy/aws/alerts.sh you@example.com" >&2; exit 2; }

say "Email topic"
TOPIC_ARN="$(aws sns create-topic --name "$TOPIC_NAME" --query TopicArn --output text)"
echo "  $TOPIC_ARN"
already="$(aws sns list-subscriptions-by-topic --topic-arn "$TOPIC_ARN" --query "Subscriptions[?Endpoint=='${EMAIL}'] | length(@)" --output text)"
if [[ "$already" == "0" ]]; then
  aws sns subscribe --topic-arn "$TOPIC_ARN" --protocol email --notification-endpoint "$EMAIL" >/dev/null
  echo "  AWS sent a message to $EMAIL: open it and click \"Confirm subscription\"."
else
  echo "  $EMAIL is already on the list."
fi

say "Count [ALERT] lines in $LOG_GROUP"
aws logs put-metric-filter --log-group-name "$LOG_GROUP" --filter-name "$FILTER_NAME" \
  --filter-pattern '"[ALERT]"' \
  --metric-transformations "metricName=${METRIC},metricNamespace=${NAMESPACE},metricValue=1,defaultValue=0"
echo "  done"

say "Alarm: one or more in 5 minutes"
aws cloudwatch put-metric-alarm --alarm-name "$ALARM_NAME" \
  --alarm-description "NarrateCue wrote an [ALERT] line (server error or failed job). Look: bash deploy/aws/logs.sh 1h | grep ALERT" \
  --namespace "$NAMESPACE" --metric-name "$METRIC" --statistic Sum --period 300 \
  --evaluation-periods 1 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold \
  --treat-missing-data notBreaching --alarm-actions "$TOPIC_ARN"
echo "  done"

show
