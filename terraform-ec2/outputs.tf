output "instance_id" {
  value = aws_instance.cloudpulse_host.id
}

output "security_group_id" {
  value = aws_security_group.cloudpulse_sg.id
}

output "public_ip" {
  value = aws_instance.cloudpulse_host.public_ip
}

output "ssm_connect_command" {
  description = "Keyless connection using AWS Systems Manager Session Manager"
  value       = "aws ssm start-session --target ${aws_instance.cloudpulse_host.id} --region ${var.aws_region}"
}

output "ssh_command" {
  value = var.key_name != "" ? "ssh -i ~/.ssh/${var.key_name}.pem ubuntu@${aws_instance.cloudpulse_host.public_ip}" : "SSH disabled (no key_name set); use ssm_connect_command"
}

output "urls_docker_compose" {
  value = {
    web_app    = "http://${aws_instance.cloudpulse_host.public_ip}:8080"
    prometheus = "http://${aws_instance.cloudpulse_host.public_ip}:9090"
    grafana    = "http://${aws_instance.cloudpulse_host.public_ip}:3000"
  }
}

output "urls_kubernetes_nodeport" {
  value = {
    web_app    = "http://${aws_instance.cloudpulse_host.public_ip}:30095"
    prometheus = "http://${aws_instance.cloudpulse_host.public_ip}:30091"
    grafana    = "http://${aws_instance.cloudpulse_host.public_ip}:30092"
  }
}
