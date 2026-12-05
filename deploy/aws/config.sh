# Shared names for the AWS deploy scripts. Nothing secret lives here.
# Sourced by the other scripts; run them from the repository folder in AWS CloudShell.
set -euo pipefail

export AWS_REGION="us-east-2"            # Ohio: next to the Neon database and the S3 bucket
export AWS_DEFAULT_REGION="$AWS_REGION"
APP="aiaudiodescriber"
BUCKET="aiaudiodescriber-media-jsv"      # private media bucket (Block Public Access on)
SECRET_NAME="aiaudiodescriber/production"
GITHUB_REPO="theparadigmshifter/AIAudioDescriber"
# The branch that goes live. A merge into it starts a build, and the build
# switches the app over. AIAD_BRANCH=<name> builds another branch by hand.
BRANCH="${AIAD_BRANCH:-main}"

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
REPO_URI="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${APP}"
SERVICE="$APP"
CLUSTER="default"
LOG_GROUP="/ecs/${APP}"

EXEC_ROLE="${APP}-ecs-execution"         # pulls the image, writes logs, reads the one secret
INFRA_ROLE="${APP}-ecs-infrastructure"   # lets ECS build the load balancer etc.
TASK_ROLE="${APP}-app"                   # what the app itself may do: its bucket only
BUILD_ROLE="${APP}-codebuild"            # builds the image and pushes it to ECR
BUILD_PROJECT="${APP}-image"

# Settings the app reads from the secret, by NAME. The scripts never read the
# values: ECS fetches each one itself when the app starts, and refuses to start
# (naming the key) if one is missing. Add each name to the secret first.
SECRET_KEYS=(DATABASE_URL SESSION_SECRET OPENAI_API_KEY ANTHROPIC_API_KEY AIAD_OWNER_USERNAME AIAD_OWNER_PASSWORD)
# Optional extras, only once they are in the secret, e.g.
#   AIAD_EXTRA_SECRET_KEYS="GEMINI_API_KEY" bash deploy/aws/deploy.sh --no-build
read -r -a EXTRA_SECRET_KEYS <<<"${AIAD_EXTRA_SECRET_KEYS:-}"

say() { printf '\n== %s\n' "$*"; }
role_arn() { echo "arn:aws:iam::${ACCOUNT_ID}:role/$1"; }
secret_arn() { aws secretsmanager describe-secret --secret-id "$SECRET_NAME" --query ARN --output text; }
service_arn() {
  aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query "services[?status=='ACTIVE'].serviceArn | [0]" --output text 2>/dev/null | grep -v '^None$' || true
}

LAST_IMAGE_FILE="$HOME/.aiad-last-image"   # build.sh writes the image it built here

# The app container: image, port, logs, plain settings, and secrets by reference.
container_json() { # image
  local image="$1" arn secrets="" k
  arn="$(secret_arn)"
  for k in "${SECRET_KEYS[@]}" "${EXTRA_SECRET_KEYS[@]}"; do
    secrets+="${secrets:+,}{\"name\":\"$k\",\"valueFrom\":\"${arn}:${k}::\"}"
  done
  cat <<JSON
{"image":"$image","containerPort":5000,
 "awsLogsConfiguration":{"logGroup":"$LOG_GROUP","logStreamPrefix":"ecs"},
 "environment":[{"name":"NODE_ENV","value":"production"},{"name":"PORT","value":"5000"},
   {"name":"AWS_REGION","value":"$AWS_REGION"},{"name":"S3_BUCKET_NAME","value":"$BUCKET"}],
 "secrets":[${secrets}]}
JSON
}
