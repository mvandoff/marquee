# infra

The Terraform that puts Marquee at https://marquee.matthewvandoff.com, and the script that deploys `main` to it.

```
browser → Route 53: marquee.matthewvandoff.com → Elastic IP
        → EC2 (t4g.small, Amazon Linux 2023): Caddy on 443, Let's Encrypt
        → the app on 127.0.0.1:3000, under systemd
        → RDS Postgres 17 (db.t4g.micro), private, over verified TLS
```

## What it makes

All in `us-east-1`, in the account's default VPC, every resource tagged `Project = marquee`:

| File | What |
| --- | --- |
| `box.tf` | The box: a t4g.small with a 20 GB gp3 disk, IMDSv2 only, an Elastic IP, and a security group that lets in 80 and 443 and nothing else. No SSH: its role allows SSM Session Manager and reading the one parameter below. |
| `database.tf` | RDS Postgres 17 on a db.t4g.micro, 20 GB gp3, encrypted, in the box's zone, not publicly accessible, taking 5432 from the box's security group only. Its password is a `random_password`, and the app's whole `DATABASE_URL` is the SSM SecureString `/marquee/database-url`. |
| `dns.tf` | One A record, `marquee.matthewvandoff.com` to the Elastic IP. It wins over the zone's `*.matthewvandoff.com` wildcard; no other record in the zone is touched. |
| `box/setup.sh.tftpl` | The box's first boot (user data): Node, Bun and Caddy, the `marquee` user, the repo in `/srv/marquee`, Amazon's RDS CA bundle, `/etc/marquee/env` from the parameter, and the `caddy` and `marquee` services. Then it migrates, seeds the database if it has no showings, builds and starts the app. |
| `box/update.sh` | Fetch and reset to `origin/main`, `bun install --frozen-lockfile`, `bun run db:migrate`, `bun run build`, restart `marquee`. First boot and `deploy.sh` both run it. |
| `box/Caddyfile.tftpl` | HTTPS, compression, `X-Robots-Tag: noindex, nofollow` on every response, its own `/robots.txt` that disallows everything, and a proxy to the app. |
| `deploy.sh` | Deploys `main`: see below. |

Bun installs, builds, migrates and seeds; Node serves (`bun run start`), since React's production server build doesn't load under Bun. The demo host keeps itself out of search engines, not the app: a cinema would want its booking site found.

It costs about $30 a month while it is up, about $1 a day: the t4g.small about $12, the db.t4g.micro about $12, the two disks about $4, the public address about $4.

## Apply

Needs Terraform 1.10 or later and AWS credentials for the account (`aws sts get-caller-identity`). State is in the S3 bucket `matthewvandoff-com-tfstate`, under `marquee/terraform.tfstate`.

```bash
cd infra
terraform init
terraform plan
terraform apply
```

The database takes five to ten minutes to create, and the box's first boot about two more: it is up when https://marquee.matthewvandoff.com answers. Its progress is in `/var/log/cloud-init-output.log` on the box.

The box's files run on first boot only, so changing `box/setup.sh.tftpl`, `box/update.sh` or `box/Caddyfile.tftpl` and applying builds a new box. So does `terraform apply -replace=aws_instance.box`, which is how to take a newer Amazon Linux: a new one alone doesn't replace the box. A new box keeps the data: the database and the address stay, and first boot seeds only a database with no showings. Starting the data over is always the command [below](#start-the-demos-data-over).

The database password is in the state file, in the parameter, and in `/etc/marquee/env` on the box (readable by root and the `marquee` user only). The state bucket is private and encrypted, which is enough for a demo.

## Deploy

Push to `main`, then:

```bash
infra/deploy.sh
```

Through `aws ssm send-command` the box runs `box/update.sh` as it is in your checkout. It prints the box's output and the commit now live, checks the site answers 200, and exits non-zero when any step fails.

## A shell on the box

Needs the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html) for the AWS CLI:

```bash
aws ssm start-session --target "$(terraform -chdir=infra output -raw instance_id)"
```

The app is `/srv/marquee`, its service `marquee` (`journalctl -u marquee`), Caddy's `caddy`.

## Start the demo's data over

Seeding empties the tables, bookings included, and fills them again. On the box:

```bash
cd /srv/marquee
sudo -u marquee env HOME=/var/lib/marquee PATH=/usr/local/bin:/usr/bin:/bin \
  bash -c 'set -a; . /etc/marquee/env; set +a; bun run db:seed'
```

## Take it all down

```bash
cd infra
terraform destroy
```

There is no final snapshot and no deletion protection, so this deletes the database and every booking in it.
