output "namespace" {
  value = kubernetes_namespace.cloudpulse.metadata[0].name
}

output "app_nodeport_url" {
  value = "http://localhost:${var.app_node_port}"
}

output "prometheus_nodeport_url" {
  value = "http://localhost:${var.prometheus_node_port}"
}

output "grafana_nodeport_url" {
  value = "http://localhost:${var.grafana_node_port}"
}
