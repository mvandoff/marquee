locals {
  domain = "marquee.matthewvandoff.com"
}

# The one record this makes. A specific name wins over the hand-made *.matthewvandoff.com
# wildcard, as www does; no other record in the zone is touched.
resource "aws_route53_record" "marquee" {
  zone_id = data.aws_route53_zone.site.zone_id
  name    = local.domain
  type    = "A"
  ttl     = 300
  records = [aws_eip.box.public_ip]
}
