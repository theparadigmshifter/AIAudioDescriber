#!/usr/bin/env bash
# Puts the app on your own web address, e.g. app.yourstudio.com.
#
#   bash deploy/aws/custom-domain.sh app.yourstudio.com
#
# Run it once: it asks AWS for a free certificate and prints the two records
# to add at the shop where you bought the domain. Add them, wait 5-30 minutes,
# then run the same line again: it attaches the domain and checks it answers.
# Safe to run any number of times. The …on.aws address keeps working too.
source "$(dirname "$0")/config.sh"
source "$(dirname "$0")/domain-lib.sh"

DOMAIN="$(echo "${1:-}" | tr 'A-Z' 'a-z')"
DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN%%/*}"
if [[ ! "$DOMAIN" =~ $DOMAIN_PATTERN ]]; then
  echo "Usage: bash deploy/aws/custom-domain.sh app.yourstudio.com" >&2
  exit 2
fi

HOST="$(app_host)"
[[ -n "$HOST" ]] || { echo "The app isn't running yet (bash deploy/aws/status.sh)." >&2; exit 1; }
FOUND="$(find_app_rule "$HOST")"
[[ -n "$FOUND" ]] || { echo "Couldn't find the load balancer for $HOST." >&2; exit 1; }
read -r _ _ LB_DNS <<<"$FOUND"

say "Remembering $DOMAIN (so every release keeps it attached)"
aws ssm put-parameter --name "$DOMAIN_PARAM" --type String --value "$DOMAIN" --overwrite --output text >/dev/null
echo "saved"

say "Certificate for $DOMAIN (free, from AWS; renews itself while the records stay)"
CERT="$(issued_cert "$DOMAIN")"
if [[ -z "$CERT" ]]; then
  CERT="$(aws acm list-certificates --certificate-statuses PENDING_VALIDATION \
    --query "CertificateSummaryList[?DomainName=='$DOMAIN'].CertificateArn | [0]" --output text | grep -v '^None$' || true)"
  if [[ -z "$CERT" ]]; then
    CERT="$(aws acm request-certificate --domain-name "$DOMAIN" --validation-method DNS \
      --tags "Key=app,Value=$APP" --query CertificateArn --output text)"
    echo "requested"
  fi
  # AWS takes a few seconds to say which record proves the domain is yours.
  for _ in $(seq 1 12); do
    VNAME="$(aws acm describe-certificate --certificate-arn "$CERT" \
      --query 'Certificate.DomainValidationOptions[0].ResourceRecord.Name' --output text 2>/dev/null || true)"
    [[ -n "$VNAME" && "$VNAME" != "None" ]] && break
    sleep 5
  done
  VVALUE="$(aws acm describe-certificate --certificate-arn "$CERT" \
    --query 'Certificate.DomainValidationOptions[0].ResourceRecord.Value' --output text)"
fi

say "Records to add where you bought the domain (DNS settings)"
if [[ -n "${VNAME:-}" ]]; then
  cat <<EOF
1) Proves the domain is yours (keep it: the certificate renews with it)
   Type:   CNAME
   Name:   ${VNAME%.}
   Target: ${VVALUE%.}

EOF
fi
cat <<EOF
$([[ -n "${VNAME:-}" ]] && echo "2" || echo "1")) Sends visitors to the app
   Type:   CNAME
   Name:   $DOMAIN
   Target: $LB_DNS

Tips: if the form asks for the name without your main domain, type only the
part before it (e.g. "app"). On Cloudflare, BEFORE you click Save, click the
orange cloud ("Proxy status") so it turns grey ("DNS only"); otherwise
Cloudflare says the target "is not allowed for a proxied record". TTL: Auto.
EOF

if [[ -z "$(issued_cert "$DOMAIN")" ]]; then
  say "Waiting for the certificate"
  echo "Not issued yet. Add the records above, wait 5-30 minutes, then run again:"
  echo "  bash deploy/aws/custom-domain.sh $DOMAIN"
  exit 0
fi

say "Attaching $DOMAIN to the app"
attach_domain "$DOMAIN"

say "Checking https://$DOMAIN"
if curl -s -m 10 "https://$DOMAIN/ping" | grep -qx ok; then
  echo "health check: ok. Your app is at https://$DOMAIN"
else
  echo "No answer yet. Check record 2 above, wait a few minutes (new records take"
  echo "time to spread), and run this again. The …on.aws address still works: https://$HOST"
fi
