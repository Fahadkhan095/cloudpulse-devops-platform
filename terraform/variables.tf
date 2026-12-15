variable "kubeconfig_path" {
  description = "Path to kubeconfig file"
  type        = string
  default     = "~/.kube/config"
}

variable "kube_context" {
  description = "Optional Kubernetes context name (e.g. minikube or docker-desktop)"
  type        = string
  default     = ""
}

variable "namespace" {
  description = "Kubernetes namespace for CloudPulse stack"
  type        = string
  default     = "cloudpulse"
}

variable "app_replicas" {
  description = "Number of CloudPulse web application pod replicas"
  type        = number
  default     = 2
}

variable "app_image" {
  description = "Docker image for CloudPulse web application"
  type        = string
  default     = "cloudpulse-web:latest"
}

variable "app_node_port" {
  description = "NodePort for CloudPulse Web UI"
  type        = number
  default     = 30095
}

variable "prometheus_node_port" {
  description = "NodePort for Prometheus UI"
  type        = number
  default     = 30091
}

variable "grafana_node_port" {
  description = "NodePort for Grafana UI"
  type        = number
  default     = 30092
}
