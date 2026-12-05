# Your own web address (custom domain) for the app. Sourced after config.sh by
# custom-domain.sh, rollout.sh and status.sh. Nothing secret here: a domain
# name is public, and is kept in Parameter Store as plain text.
#
# How it is attached (AWS's own steps for Express Mode, done by script):
# the load balancer's HTTPS listener gets the domain's certificate, and the
# app's listener rule answers the domain as well as its own …on.aws address.

DOMAIN_PARAM="/${APP}/custom-domain"
DOMAIN_PATTERN='^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'

saved_domain() { # the domain set up with custom-domain.sh, or nothing
  local d
  d="$(aws ssm get-parameter --name "$DOMAIN_PARAM" --query Parameter.Value --output text 2>/dev/null || true)"
  [[ "$d" =~ $DOMAIN_PATTERN ]] && echo "$d" || true
}

app_host() { # the app's own …on.aws host name
  local arn url
  arn="$(service_arn)"; [[ -n "$arn" ]] || return 0
  url="$(aws ecs describe-express-gateway-service --service-arn "$arn" \
    --query 'service.activeConfigurations[0].ingressPaths[0].endpoint' --output text 2>/dev/null || true)"
  [[ -n "$url" && "$url" != "None" ]] || return 0
  url="${url#http://}"; url="${url#https://}"; echo "${url%%/*}"
}

issued_cert() { # ARN of an issued certificate for the domain, or nothing
  aws acm list-certificates --certificate-statuses ISSUED \
    --query "CertificateSummaryList[?DomainName=='$1'].CertificateArn | [0]" --output text 2>/dev/null | grep -v '^None$' || true
}

# Finds the HTTPS listener and the listener rule that send the app's own host
# to the app. Prints "<listener-arn> <rule-arn> <load-balancer-dns>", or nothing.
find_app_rule() {
  local host="$1" lb lbdns listener rule
  for lb in $(aws elbv2 describe-load-balancers --query 'LoadBalancers[?Type==`application`].LoadBalancerArn' --output text); do
    lbdns="$(aws elbv2 describe-load-balancers --load-balancer-arns "$lb" --query 'LoadBalancers[0].DNSName' --output text)"
    for listener in $(aws elbv2 describe-listeners --load-balancer-arn "$lb" --query 'Listeners[?Protocol==`HTTPS`].ListenerArn' --output text); do
      rule="$(aws elbv2 describe-rules --listener-arn "$listener" --output json | python3 -c '
import json, sys
host = sys.argv[1]
for r in json.load(sys.stdin)["Rules"]:
    for c in r.get("Conditions", []):
        values = (c.get("HostHeaderConfig") or {}).get("Values") or c.get("Values") or []
        if c.get("Field") == "host-header" and host in values:
            print(r["RuleArn"]); sys.exit()
' "$host")"
      if [[ -n "$rule" ]]; then echo "$listener $rule $lbdns"; return 0; fi
    done
  done
}

# Makes sure the domain is attached: certificate on the listener, domain in the
# rule. Safe to run any number of times. Returns 1 if something is missing.
attach_domain() { # domain
  local domain="$1" host cert found listener rule
  host="$(app_host)"; [[ -n "$host" ]] || { echo "The app isn't running yet, so there is nothing to attach the domain to."; return 1; }
  cert="$(issued_cert "$domain")"; [[ -n "$cert" ]] || { echo "No issued certificate for $domain yet."; return 1; }
  found="$(find_app_rule "$host")"; [[ -n "$found" ]] || { echo "Couldn't find the load balancer rule for $host."; return 1; }
  read -r listener rule _ <<<"$found"

  if ! aws elbv2 describe-listener-certificates --listener-arn "$listener" \
      --query 'Certificates[].CertificateArn' --output text | tr '\t' '\n' | grep -qx "$cert"; then
    aws elbv2 add-listener-certificates --listener-arn "$listener" --certificates "CertificateArn=$cert" --output text >/dev/null
    echo "Certificate for $domain added to the load balancer."
  fi

  # Rewrite only the host-header condition; other conditions stay as they are.
  local new
  new="$(aws elbv2 describe-rules --rule-arns "$rule" --output json | python3 -c '
import json, sys
domain = sys.argv[1]
rule = json.load(sys.stdin)["Rules"][0]
out, changed = [], False
for c in rule["Conditions"]:
    field = c["Field"]
    if field == "host-header":
        values = (c.get("HostHeaderConfig") or {}).get("Values") or c.get("Values") or []
        if domain not in values:
            values, changed = values + [domain], True
        out.append({"Field": field, "HostHeaderConfig": {"Values": values}})
    else:
        # AWS returns both the old "Values" and the newer "...Config" form; it accepts only one back.
        if any(k.endswith("Config") for k in c):
            c.pop("Values", None)
        out.append(c)
print(json.dumps(out) if changed else "")
' "$domain")"
  if [[ -n "$new" ]]; then
    aws elbv2 modify-rule --rule-arn "$rule" --conditions "$new" --output text >/dev/null
    echo "The app now answers on $domain as well as $host."
  fi
  return 0
}
