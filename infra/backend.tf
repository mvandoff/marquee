# State lives in S3, in the bucket matthewvandoff.com's own Terraform uses, under a key of
# its own. The bucket is versioned, encrypted and private, and was made by hand outside
# Terraform. The state holds the database password: see README.md.
terraform {
  backend "s3" {
    bucket       = "matthewvandoff-com-tfstate"
    key          = "marquee/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}
