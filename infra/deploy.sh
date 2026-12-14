#!/usr/bin/env bash
# Deploy origin/main to the Marquee box, from the Mac: through SSM, the box fetches and
# resets to origin/main, installs, builds, migrates and restarts the app (box/update.sh).
# Prints the box's output and the commit now live; exits non-zero if any step fails.
set -euo pipefail

region=us-east-1
url=https://marquee.matthewvandoff.com
here=$(cd "$(dirname "$0")" && pwd)

instance=$(aws ec2 describe-instances --region "$region" \
  --filters Name=tag:Name,Values=marquee Name=tag:Project,Values=marquee Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].InstanceId' --output text)
if [ -z "$instance" ] || [ "$(wc -w <<<"$instance")" -ne 1 ]; then
  echo "Expected one running box tagged Name=marquee, found: ${instance:-none}" >&2
  exit 1
fi

# The script travels as base64, so no quoting stands between it and the box.
script=$(base64 <"$here/box/update.sh" | tr -d '\n')
remote="bash -c \\\"\$(echo $script | base64 -d)\\\" update"

echo "Deploying origin/main to $instance..."
command_id=$(aws ssm send-command --region "$region" \
  --instance-ids "$instance" \
  --document-name AWS-RunShellScript \
  --comment "Deploy origin/main" \
  --parameters "{\"commands\":[\"$remote\"],\"executionTimeout\":[\"1800\"]}" \
  --query Command.CommandId --output text)

invocation() {
  aws ssm get-command-invocation --region "$region" \
    --command-id "$command_id" --instance-id "$instance" --query "$1" --output text
}

status=Pending
while :; do
  status=$(invocation Status 2>/dev/null || echo Pending)
  case "$status" in
    Pending | InProgress | Delayed) sleep 5 ;;
    *) break ;;
  esac
done

invocation StandardOutputContent
errors=$(invocation StandardErrorContent)
if [ -n "$errors" ] && [ "$errors" != "None" ]; then
  echo "$errors" >&2
fi

if [ "$status" != Success ]; then
  echo "Deploy failed: $status" >&2
  exit 1
fi

code=$(curl -sS -o /dev/null -w '%{http_code}' "$url/")
echo "$url answers $code"
[ "$code" = 200 ]
