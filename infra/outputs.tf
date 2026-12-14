output "url" {
  value = "https://${local.domain}"
}

output "instance_id" {
  description = "For a shell: aws ssm start-session --target <instance_id>"
  value       = aws_instance.box.id
}

output "public_ip" {
  value = aws_eip.box.public_ip
}

output "database_endpoint" {
  value = aws_db_instance.database.address
}
