# RDS Postgres, private to the box, in the box's zone, reached over verified TLS.

resource "random_password" "database" {
  length  = 32
  special = false
}

resource "aws_db_subnet_group" "database" {
  name       = "marquee"
  subnet_ids = data.aws_subnets.default.ids
}

resource "aws_security_group" "database" {
  name        = "marquee-database"
  description = "Marquee database: Postgres from the box only"
  vpc_id      = data.aws_vpc.default.id
}

resource "aws_vpc_security_group_ingress_rule" "database_from_box" {
  security_group_id            = aws_security_group.database.id
  description                  = "Postgres from the box"
  referenced_security_group_id = aws_security_group.box.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

# A demo: one zone, no final snapshot and no deletion protection, so `terraform destroy`
# takes it down in one go. Postgres 17's default parameter group already refuses
# connections without TLS (rds.force_ssl = 1).
resource "aws_db_instance" "database" {
  identifier        = "marquee"
  engine            = "postgres"
  engine_version    = "17"
  instance_class    = "db.t4g.micro"
  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = "marquee"
  username = "marquee"
  password = random_password.database.result

  db_subnet_group_name   = aws_db_subnet_group.database.name
  vpc_security_group_ids = [aws_security_group.database.id]
  availability_zone      = local.zone
  multi_az               = false
  publicly_accessible    = false

  skip_final_snapshot = true
  deletion_protection = false
  apply_immediately   = true
}

# The app's whole DATABASE_URL, which the box reads on first boot. sslmode=verify-full
# checks the server's certificate against Amazon's CA bundle and its host name, which is
# why the URL names the DNS endpoint and not an address.
resource "aws_ssm_parameter" "database_url" {
  name  = "/marquee/database-url"
  type  = "SecureString"
  value = "postgres://${aws_db_instance.database.username}:${random_password.database.result}@${aws_db_instance.database.address}:${aws_db_instance.database.port}/${aws_db_instance.database.db_name}?sslmode=verify-full&sslrootcert=/etc/marquee/global-bundle.pem"
}
