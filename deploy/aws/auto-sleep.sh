#!/usr/bin/env bash
# Auto-sleep: the app switches itself off after 1 hour with nobody signed in
# using it and no job running, and wakes up when someone opens it.
# Safe to re-run.
#
#   bash deploy/aws/auto-sleep.sh        set up (or update)
#   bash deploy/aws/auto-sleep.sh show   what is set up, and whether the app is awake
#   bash deploy/aws/auto-sleep.sh off    stop sleeping automatically (the app stays as it is now)
#
# How it works:
#  - The app writes an "[IDLE]" log line every 5 minutes once it has been idle
#    for an hour (server/services/idle.ts). An alarm on those lines calls a
#    small function that sets the app to 0 copies, like stop.sh does.
#  - While it is off, opening the app gets the load balancer's "503 Service
#    Temporarily Unavailable" page. That raises a second alarm, which calls the
#    same function to start 1 copy, like start.sh. Refresh after about 3 minutes.
#
# Cost: the function and alarms are about 20 cents a month. Sleeping saves the
# app's compute; the load balancer (the web address) still costs about a dollar a day.
# By hand at any time: bash deploy/aws/stop.sh / bash deploy/aws/start.sh
source "$(dirname "$0")/config.sh"
source "$(dirname "$0")/domain-lib.sh"

FN="${APP}-sleep-wake"
FN_ROLE="${APP}-sleep-wake"
IDLE_FILTER="${APP}-idle-lines"
NAMESPACE="NarrateCue"
IDLE_METRIC="IdleLines"
SLEEP_ALARM="${APP}-sleep-when-idle"
WAKE_ALARM="${APP}-wake-on-visit"

show() {
  say "Alarms"
  aws cloudwatch describe-alarms --alarm-names "$SLEEP_ALARM" "$WAKE_ALARM" \
    --query 'MetricAlarms[].{alarm:AlarmName,state:StateValue,actions:ActionsEnabled,since:StateUpdatedTimestamp}' --output table
  say "App copies running"
  local arn; arn="$(service_arn)"
  [[ -n "$arn" ]] && aws ecs describe-services --cluster "$CLUSTER" --services "$arn" \
    --query 'services[0].{wanted:desiredCount,running:runningCount}' --output table
}

case "${1:-}" in
  show) show; exit 0 ;;
  off)
    aws cloudwatch disable-alarm-actions --alarm-names "$SLEEP_ALARM" "$WAKE_ALARM"
    say "Auto-sleep is off. Turn it on again: bash deploy/aws/auto-sleep.sh"; exit 0 ;;
  "") ;;
  *) echo "Usage: bash deploy/aws/auto-sleep.sh [show|off]" >&2; exit 2 ;;
esac

ARN="$(service_arn)"; [[ -n "$ARN" ]] || { echo "No service yet (bash deploy/aws/setup.sh)." >&2; exit 1; }
HOST="$(app_host)"; FOUND="$(find_app_rule "$HOST")"
[[ -n "$FOUND" ]] || { echo "Couldn't find the load balancer. Is the app running? (bash deploy/aws/start.sh)" >&2; exit 1; }
read -r LISTENER _ _ <<<"$FOUND"
LB_ARN="$(aws elbv2 describe-listeners --listener-arns "$LISTENER" --query 'Listeners[0].LoadBalancerArn' --output text)"
LB_DIM="${LB_ARN#*:loadbalancer/}"   # app/<name>/<id>, how CloudWatch names the load balancer

say "Role for the sleep/wake function (only this app's copy count)"
TRUST='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
aws iam get-role --role-name "$FN_ROLE" >/dev/null 2>&1 || \
  aws iam create-role --role-name "$FN_ROLE" --assume-role-policy-document "$TRUST" --description "Sleeps and wakes ${APP}" >/dev/null
SVC_RES="arn:aws:ecs:${AWS_REGION}:${ACCOUNT_ID}:service/${CLUSTER}/${SERVICE}"
aws iam put-role-policy --role-name "$FN_ROLE" --policy-name sleep-wake --policy-document "{
 \"Version\":\"2012-10-17\",\"Statement\":[
  {\"Effect\":\"Allow\",\"Action\":[\"ecs:UpdateService\",\"ecs:DescribeServices\"],\"Resource\":\"${SVC_RES}\"},
  {\"Effect\":\"Allow\",\"Action\":[\"application-autoscaling:RegisterScalableTarget\",\"application-autoscaling:DescribeScalableTargets\"],\"Resource\":\"*\"},
  {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"arn:aws:logs:${AWS_REGION}:${ACCOUNT_ID}:log-group:/aws/lambda/${FN}:*\"}
 ]}"
echo "  $FN_ROLE ready"

say "Sleep/wake function"
WORK="$(mktemp -d)"
cat > "$WORK/index.py" <<PY
# Called by the two alarms: "sleep" sets the app to 0 copies, "wake" to 1 (like stop.sh / start.sh).
import boto3
CLUSTER, SERVICE = "${CLUSTER}", "${SERVICE}"
def handler(event, context):
    alarm = (event.get("alarmData") or {}).get("alarmName", "")
    state = ((event.get("alarmData") or {}).get("state") or {}).get("value", "")
    if state != "ALARM":
        return {"skipped": state}
    n = 0 if alarm == "${SLEEP_ALARM}" else 1
    boto3.client("application-autoscaling").register_scalable_target(
        ServiceNamespace="ecs", ScalableDimension="ecs:service:DesiredCount",
        ResourceId=f"service/{CLUSTER}/{SERVICE}", MinCapacity=n, MaxCapacity=n)
    boto3.client("ecs").update_service(cluster=CLUSTER, service=SERVICE, desiredCount=n)
    print(f"{alarm}: app set to {n} copies")
    return {"copies": n}
PY
(cd "$WORK" && zip -q fn.zip index.py)
if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$WORK/fn.zip" >/dev/null
else
  echo "  (waiting 10 s for the new role to be usable)"; sleep 10
  aws lambda create-function --function-name "$FN" --runtime python3.12 --handler index.handler \
    --role "$(role_arn "$FN_ROLE")" --zip-file "fileb://$WORK/fn.zip" --timeout 30 --memory-size 128 >/dev/null
fi
rm -rf "$WORK"
aws lambda wait function-active-v2 --function-name "$FN"
FN_ARN="$(aws lambda get-function --function-name "$FN" --query Configuration.FunctionArn --output text)"
for alarm in "$SLEEP_ALARM" "$WAKE_ALARM"; do
  aws lambda add-permission --function-name "$FN" --statement-id "alarm-${alarm}" --action lambda:InvokeFunction \
    --principal lambda.alarms.cloudwatch.amazonaws.com \
    --source-arn "arn:aws:cloudwatch:${AWS_REGION}:${ACCOUNT_ID}:alarm:${alarm}" >/dev/null 2>&1 || true
done
echo "  $FN ready"

say "Count the app's [IDLE] lines"
aws logs put-metric-filter --log-group-name "$LOG_GROUP" --filter-name "$IDLE_FILTER" --filter-pattern '"[IDLE]"' \
  --metric-transformations "metricName=${IDLE_METRIC},metricNamespace=${NAMESPACE},metricValue=1,defaultValue=0"

say "Alarm: idle for an hour -> sleep"
aws cloudwatch put-metric-alarm --alarm-name "$SLEEP_ALARM" \
  --alarm-description "NarrateCue idle 1 hour (no signed-in use, no jobs): switch the app off" \
  --namespace "$NAMESPACE" --metric-name "$IDLE_METRIC" --statistic Sum --period 300 --evaluation-periods 1 \
  --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold --treat-missing-data notBreaching \
  --alarm-actions "$FN_ARN"

say "Alarm: someone opened the app while it sleeps -> wake"
aws cloudwatch put-metric-alarm --alarm-name "$WAKE_ALARM" \
  --alarm-description "Visit while NarrateCue is off (load balancer 503): start 1 copy" \
  --namespace AWS/ApplicationELB --metric-name HTTPCode_ELB_503_Count --dimensions "Name=LoadBalancer,Value=${LB_DIM}" \
  --statistic Sum --period 60 --evaluation-periods 1 --threshold 1 --comparison-operator GreaterThanOrEqualToThreshold \
  --treat-missing-data notBreaching --alarm-actions "$FN_ARN"

aws cloudwatch enable-alarm-actions --alarm-names "$SLEEP_ALARM" "$WAKE_ALARM"
show
say "Done. The app sleeps after 1 idle hour; opening it wakes it (refresh after about 3 minutes)."
