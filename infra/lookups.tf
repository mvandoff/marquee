# Existing resources, read but never managed here. The zone's other records (www, the
# apex, the *.matthewvandoff.com wildcard, Zoho's MX/SPF/DKIM and the certificate's
# validation CNAME) belong to matthewvandoff.com's own Terraform or were made by hand.

data "aws_route53_zone" "site" {
  name         = "matthewvandoff.com"
  private_zone = false
}

# The account's default VPC and its subnets: no VPC, NAT or load balancer of our own.
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }

  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

# The box and the database share one zone, the first that offers the box's size.
data "aws_ec2_instance_type_offerings" "box" {
  location_type = "availability-zone"

  filter {
    name   = "instance-type"
    values = [local.box_type]
  }
}

locals {
  box_type = "t4g.small"
  zone     = sort(data.aws_ec2_instance_type_offerings.box.locations)[0]
}

data "aws_subnet" "box" {
  vpc_id            = data.aws_vpc.default.id
  availability_zone = local.zone
  default_for_az    = true
}

# The latest Amazon Linux 2023 for arm64, from Amazon's public parameter.
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}
