#!/usr/bin/env bash
# One-time setup (safe to run again): image repository, permissions, log
# group and the CodeBuild project that builds the image from GitHub.
#
#   bash deploy/aws/setup.sh <github-connection-arn>
#
# The connection ARN comes from the console: Developer Tools > Settings >
# Connections > Create connection > GitHub (see docs/deploy-aws.md).
source "$(dirname "$0")/config.sh"

CONNECTION_ARN="${1:-}"
if [[ "$CONNECTION_ARN" != arn:aws:code*connections:* ]]; then
  echo "Usage: bash deploy/aws/setup.sh <github-connection-arn>  (arn:aws:codeconnections:...)" >&2
  exit 2
fi
STATUS="$(aws codeconnections get-connection --connection-arn "$CONNECTION_ARN" --query Connection.ConnectionStatus --output text)"
[[ "$STATUS" == "AVAILABLE" ]] || { echo "The GitHub connection is $STATUS; finish it in the console first (Update pending connection)." >&2; exit 1; }

SECRET_ARN="$(secret_arn)"

ensure_role() { # name, trusted service
  local name="$1" svc="$2"
  if ! aws iam get-role --role-name "$name" >/dev/null 2>&1; then
    aws iam create-role --role-name "$name" --output text --query Role.Arn \
      --assume-role-policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"$svc\"},\"Action\":\"sts:AssumeRole\"}]}"
  else
    echo "exists: $name"
  fi
}

say "AWS's own helper roles for ECS, the load balancer and scaling (new accounts lack them)"
for svc in ecs.amazonaws.com elasticloadbalancing.amazonaws.com ecs.application-autoscaling.amazonaws.com; do
  aws iam create-service-linked-role --aws-service-name "$svc" --query Role.RoleName --output text 2>/dev/null \
    || echo "exists: $svc"
done

say "Image repository (ECR), scanned on push, keeps the last 10 images"
aws ecr describe-repositories --repository-names "$APP" >/dev/null 2>&1 || \
  aws ecr create-repository --repository-name "$APP" --image-scanning-configuration scanOnPush=true --query repository.repositoryUri --output text
aws ecr put-lifecycle-policy --repository-name "$APP" --output text --query repositoryName --lifecycle-policy-text \
  '{"rules":[{"rulePriority":1,"description":"keep last 10","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":10},"action":{"type":"expire"}}]}'

say "Log groups (kept 30 days)"
for g in "$LOG_GROUP" "/codebuild/${BUILD_PROJECT}"; do
  aws logs create-log-group --log-group-name "$g" 2>/dev/null || echo "exists: $g"
  aws logs put-retention-policy --log-group-name "$g" --retention-in-days 30
done

say "Role: ECS execution (pull image, write logs, read only the app's secret)"
ensure_role "$EXEC_ROLE" ecs-tasks.amazonaws.com
aws iam attach-role-policy --role-name "$EXEC_ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
aws iam put-role-policy --role-name "$EXEC_ROLE" --policy-name read-app-secret --policy-document "{
  \"Version\":\"2012-10-17\",
  \"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"secretsmanager:GetSecretValue\",\"Resource\":\"$SECRET_ARN\"}]}"

say "Role: ECS infrastructure (load balancer, certificate, scaling)"
ensure_role "$INFRA_ROLE" ecs.amazonaws.com
aws iam attach-role-policy --role-name "$INFRA_ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSInfrastructureRoleforExpressGatewayServices

say "Role: the app (its own bucket's media folders, and Amazon Transcribe)"
ensure_role "$TASK_ROLE" ecs-tasks.amazonaws.com
aws iam put-role-policy --role-name "$TASK_ROLE" --policy-name media-bucket --policy-document "{
  \"Version\":\"2012-10-17\",
  \"Statement\":[
    {\"Effect\":\"Allow\",\"Action\":[\"s3:GetObject\",\"s3:PutObject\",\"s3:DeleteObject\"],
     \"Resource\":[\"arn:aws:s3:::${BUCKET}/uploads/*\",\"arn:aws:s3:::${BUCKET}/thumbnails/*\",\"arn:aws:s3:::${BUCKET}/transcripts/*\"]},
    {\"Effect\":\"Allow\",\"Action\":\"s3:ListBucket\",\"Resource\":\"arn:aws:s3:::${BUCKET}\"},
    {\"Sid\":\"Transcription\",\"Effect\":\"Allow\",
     \"Action\":[\"transcribe:StartTranscriptionJob\",\"transcribe:GetTranscriptionJob\",\"transcribe:DeleteTranscriptionJob\"],
     \"Resource\":\"*\"}]}"

say "Role: CodeBuild (read the GitHub connection, push to this one repository, write build logs, switch the live app)"
ensure_role "$BUILD_ROLE" codebuild.amazonaws.com
aws iam put-role-policy --role-name "$BUILD_ROLE" --policy-name build-image --policy-document "{
  \"Version\":\"2012-10-17\",
  \"Statement\":[
    {\"Effect\":\"Allow\",\"Action\":[\"codeconnections:GetConnectionToken\",\"codeconnections:GetConnection\",\"codeconnections:UseConnection\",
       \"codestar-connections:GetConnectionToken\",\"codestar-connections:GetConnection\",\"codestar-connections:UseConnection\"],
     \"Resource\":\"$CONNECTION_ARN\"},
    {\"Effect\":\"Allow\",\"Action\":\"ecr:GetAuthorizationToken\",\"Resource\":\"*\"},
    {\"Effect\":\"Allow\",\"Action\":[\"ecr:BatchCheckLayerAvailability\",\"ecr:BatchGetImage\",\"ecr:GetDownloadUrlForLayer\",\"ecr:InitiateLayerUpload\",
       \"ecr:UploadLayerPart\",\"ecr:CompleteLayerUpload\",\"ecr:PutImage\"],
     \"Resource\":\"arn:aws:ecr:${AWS_REGION}:${ACCOUNT_ID}:repository/${APP}\"},
    {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogStream\",\"logs:PutLogEvents\"],
     \"Resource\":\"arn:aws:logs:${AWS_REGION}:${ACCOUNT_ID}:log-group:/codebuild/${BUILD_PROJECT}:*\"},
    {\"Sid\":\"SwitchTheLiveApp\",\"Effect\":\"Allow\",\"Action\":[\"ecs:DescribeServices\",\"ecs:DescribeExpressGatewayService\",
       \"ecs:UpdateExpressGatewayService\",\"ecs:RegisterTaskDefinition\",\"ecs:DescribeTaskDefinition\",\"ecs:UpdateService\",
       \"ecs:DescribeClusters\",\"ecs:ListServiceDeployments\",\"ecs:DescribeServiceDeployments\",
       \"ecs:ListTasks\",\"ecs:DescribeTasks\"],\"Resource\":\"*\"},
    {\"Effect\":\"Allow\",\"Action\":\"iam:PassRole\",
     \"Resource\":[\"$(role_arn "$EXEC_ROLE")\",\"$(role_arn "$TASK_ROLE")\",\"$(role_arn "$INFRA_ROLE")\"],
     \"Condition\":{\"StringEquals\":{\"iam:PassedToService\":[\"ecs.amazonaws.com\",\"ecs-tasks.amazonaws.com\"]}}},
    {\"Effect\":\"Allow\",\"Action\":\"secretsmanager:DescribeSecret\",\"Resource\":\"$SECRET_ARN\"},
    {\"Effect\":\"Allow\",\"Action\":[\"logs:FilterLogEvents\",\"logs:DescribeLogGroups\",\"logs:DescribeLogStreams\"],
     \"Resource\":\"arn:aws:logs:${AWS_REGION}:${ACCOUNT_ID}:log-group:${LOG_GROUP}:*\"},
    {\"Sid\":\"KeepYourDomainAttached\",\"Effect\":\"Allow\",\"Action\":\"ssm:GetParameter\",
     \"Resource\":\"arn:aws:ssm:${AWS_REGION}:${ACCOUNT_ID}:parameter/${APP}/custom-domain\"},
    {\"Effect\":\"Allow\",\"Action\":[\"acm:ListCertificates\",\"elasticloadbalancing:DescribeLoadBalancers\",
       \"elasticloadbalancing:DescribeListeners\",\"elasticloadbalancing:DescribeRules\",\"elasticloadbalancing:DescribeListenerCertificates\",
       \"elasticloadbalancing:AddListenerCertificates\",\"elasticloadbalancing:ModifyRule\"],\"Resource\":\"*\"}]}"

say "Waiting 15 s for the new roles to take effect"
sleep 15

say "CodeBuild project: builds the image from GitHub, ARM64"
SOURCE="{\"type\":\"GITHUB\",\"location\":\"https://github.com/${GITHUB_REPO}.git\",\"gitCloneDepth\":1,\"buildspec\":\"buildspec.yml\",\"auth\":{\"type\":\"CODECONNECTIONS\",\"resource\":\"$CONNECTION_ARN\"}}"
ENVIRONMENT="{\"type\":\"ARM_CONTAINER\",\"image\":\"aws/codebuild/amazonlinux-aarch64-standard:3.0\",\"computeType\":\"BUILD_GENERAL1_LARGE\",\"privilegedMode\":true,\"environmentVariables\":[{\"name\":\"REPO_URI\",\"value\":\"$REPO_URI\"}]}"
LOGS="{\"cloudWatchLogs\":{\"status\":\"ENABLED\",\"groupName\":\"/codebuild/${BUILD_PROJECT}\"}}"
if aws codebuild batch-get-projects --names "$BUILD_PROJECT" --query 'projects[0].name' --output text | grep -q "$BUILD_PROJECT"; then
  aws codebuild update-project --name "$BUILD_PROJECT" --source "$SOURCE" --environment "$ENVIRONMENT" --logs-config "$LOGS" \
    --service-role "$(role_arn "$BUILD_ROLE")" --source-version "$BRANCH" --timeout-in-minutes 30 --query project.name --output text
else
  aws codebuild create-project --name "$BUILD_PROJECT" --source "$SOURCE" --environment "$ENVIRONMENT" --logs-config "$LOGS" \
    --artifacts type=NO_ARTIFACTS --service-role "$(role_arn "$BUILD_ROLE")" --source-version "$BRANCH" --timeout-in-minutes 30 \
    --query project.name --output text
fi

say "Automatic releases: a push to $BRANCH (a merged pull request) starts a build"
FILTERS="[[{\"type\":\"EVENT\",\"pattern\":\"PUSH\"},{\"type\":\"HEAD_REF\",\"pattern\":\"^refs/heads/${BRANCH}\$\"}]]"
if [[ "$(aws codebuild batch-get-projects --names "$BUILD_PROJECT" --query 'projects[0].webhook' --output text)" == "None" ]]; then
  aws codebuild create-webhook --project-name "$BUILD_PROJECT" --filter-groups "$FILTERS" --query webhook.filterGroups --output text
else
  aws codebuild update-webhook --project-name "$BUILD_PROJECT" --filter-groups "$FILTERS" --query webhook.filterGroups --output text
fi

say "Setup done. Next: bash deploy/aws/build.sh (first time), afterwards just merge into $BRANCH"
