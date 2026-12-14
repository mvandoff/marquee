# The box: one EC2 instance running Caddy on 80 and 443 and the app on localhost:3000.

resource "aws_security_group" "box" {
  name        = "marquee-box"
  description = "Marquee box: HTTP and HTTPS from anywhere, nothing else"
  vpc_id      = data.aws_vpc.default.id
}

# 80 and 443 only. No SSH: a shell is SSM Session Manager (README.md).
resource "aws_vpc_security_group_ingress_rule" "box_web" {
  for_each = toset(["80", "443"])

  security_group_id = aws_security_group.box.id
  description       = "Caddy"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = tonumber(each.key)
  to_port           = tonumber(each.key)
}

resource "aws_vpc_security_group_egress_rule" "box_all" {
  security_group_id = aws_security_group.box.id
  description       = "Packages, GitHub, certificates, SSM and the database"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# The box's role: Session Manager, and reading the one parameter with the database URL.
data "aws_iam_policy_document" "box_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "box" {
  name               = "marquee-box"
  assume_role_policy = data.aws_iam_policy_document.box_assume.json
}

resource "aws_iam_role_policy_attachment" "box_ssm" {
  role       = aws_iam_role.box.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "box_database_url" {
  statement {
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.database_url.arn]
  }
}

resource "aws_iam_role_policy" "box_database_url" {
  name   = "read-database-url"
  role   = aws_iam_role.box.id
  policy = data.aws_iam_policy_document.box_database_url.json
}

resource "aws_iam_instance_profile" "box" {
  name = "marquee-box"
  role = aws_iam_role.box.name
}

# The address comes first, so the box can wait for it before it reaches the internet:
# moving a public address breaks the connections open on the old one.
resource "aws_eip" "box" {
  domain = "vpc"

  tags = {
    Name = "marquee"
  }
}

resource "aws_instance" "box" {
  ami                    = data.aws_ssm_parameter.al2023.insecure_value
  instance_type          = local.box_type
  subnet_id              = data.aws_subnet.box.id
  vpc_security_group_ids = [aws_security_group.box.id]
  iam_instance_profile   = aws_iam_instance_profile.box.name

  # First boot only. A change to box/setup.sh.tftpl, box/update.sh or box/Caddyfile.tftpl
  # builds a new box on the next apply. The database, its bookings and the address stay:
  # first boot seeds only a database with no showings.
  user_data = templatefile("${path.module}/box/setup.sh.tftpl", {
    region        = "us-east-1"
    domain        = local.domain
    address       = aws_eip.box.public_ip
    parameter     = aws_ssm_parameter.database_url.name
    repository    = "https://github.com/mvandoff/marquee"
    node_version  = "24.24.0"
    bun_version   = "1.3.13"
    caddy_version = "2.11.9"
    update_script = file("${path.module}/box/update.sh")
    caddyfile     = templatefile("${path.module}/box/Caddyfile.tftpl", { domain = local.domain })
  })
  user_data_replace_on_change = true

  root_block_device {
    volume_type = "gp3"
    volume_size = 20
    encrypted   = true
  }

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = {
    Name = "marquee"
  }

  # A newer Amazon Linux shouldn't replace a running box: taking it is a deliberate
  # `terraform apply -replace=aws_instance.box`.
  lifecycle {
    ignore_changes = [ami]
  }

  # First boot downloads, reads the parameter and migrates the database it names.
  depends_on = [
    aws_vpc_security_group_egress_rule.box_all,
    aws_iam_role_policy.box_database_url,
    aws_iam_role_policy_attachment.box_ssm,
  ]
}

resource "aws_eip_association" "box" {
  instance_id   = aws_instance.box.id
  allocation_id = aws_eip.box.id
}
