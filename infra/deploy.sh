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

# Wait up to 15 minutes, longer than any build, and give up after a minute of the AWS CLI
# failing outright (expired credentials, say).
deadline=$((SECONDS + 900))
failures=0
while :; do
  if status=$(invocation Status 2>/dev/null); then
    failures=0
  else
    status=Pending
    failures=$((failures + 1))
    if [ "$failures" -ge 12 ]; then
      echo "The AWS CLI kept failing to read command $command_id: are your credentials still good?" >&2
      exit 1
    fi
  fi
  case "$status" in
    Pending | InProgress | Delayed) ;;
    *) break ;;
  esac
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "Gave up waiting on command $command_id after 15 minutes (last status: $status)." >&2
    exit 1
  fi
  sleep 5
done

# The CLI prints None for an empty field.
output=$(invocation StandardOutputContent)
[ "$output" != "None" ] && echo "$output"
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
