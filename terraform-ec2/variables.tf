variable "aws_region" {
  description = "AWS Region to deploy the EC2 instance"
  type        = string
  default     = "us-east-1"
}

variable "instance_type" {
  description = "EC2 instance type (t3.medium recommended for Docker + K3s + Prometheus + Grafana)"
  type        = string
  default     = "t3.medium"
}

variable "allowed_cidr" {
  description = "Your public IP CIDR allowed to access Web/Prometheus/Grafana/SSH (e.g. 203.0.113.10/32)"
  type        = string
}

variable "key_name" {
  description = "Optional EC2 Key Pair name for SSH access (leave empty to use AWS SSM Session Manager only)"
  type        = string
  default     = ""
}

variable "install_k3s" {
  description = "Install single-node Kubernetes (K3s) on the EC2 instance in addition to Docker"
  type        = bool
  default     = true
}

variable "project_name" {
  description = "Resource name prefix"
  type        = string
  default     = "cloudpulse-devops"
}
