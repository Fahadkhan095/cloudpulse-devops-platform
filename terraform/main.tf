resource "kubernetes_namespace" "cloudpulse" {
  metadata {
    name = var.namespace
    labels = {
      "app.kubernetes.io/managed-by" = "terraform"
      "environment"                  = "production"
    }
  }
}

resource "kubernetes_config_map" "app_config" {
  metadata {
    name      = "cloudpulse-app-config"
    namespace = kubernetes_namespace.cloudpulse.metadata[0].name
  }

  data = {
    PORT        = "8080"
    APP_ENV     = "Terraform-Managed-K8s"
    APP_VERSION = "v1.0.0"
    DEPLOYED_BY = "Terraform + Kubernetes + Prometheus + Grafana"
  }
}

resource "kubernetes_deployment" "cloudpulse_web" {
  metadata {
    name      = "cloudpulse-web"
    namespace = kubernetes_namespace.cloudpulse.metadata[0].name
    labels = {
      app        = "cloudpulse-web"
      managed-by = "terraform"
    }
  }

  spec {
    replicas = var.app_replicas

    selector {
      match_labels = {
        app = "cloudpulse-web"
      }
    }

    template {
      metadata {
        labels = {
          app = "cloudpulse-web"
        }
        annotations = {
          "prometheus.io/scrape" = "true"
          "prometheus.io/path"   = "/metrics"
          "prometheus.io/port"   = "8080"
        }
      }

      spec {
        container {
          name              = "cloudpulse-web"
          image             = var.app_image
          image_pull_policy = "IfNotPresent"

          port {
            container_port = 8080
            name           = "http"
          }

          env {
            name = "POD_NAME"
            value_from {
              field_ref {
                field_path = "metadata.name"
              }
            }
          }
          env {
            name = "POD_IP"
            value_from {
              field_ref {
                field_path = "status.podIP"
              }
            }
          }
          env {
            name = "NODE_NAME"
            value_from {
              field_ref {
                field_path = "spec.nodeName"
              }
            }
          }
          env {
            name = "POD_NAMESPACE"
            value_from {
              field_ref {
                field_path = "metadata.namespace"
              }
            }
          }

          env_from {
            config_map_ref {
              name = kubernetes_config_map.app_config.metadata[0].name
            }
          }

          resources {
            requests = {
              cpu    = "50m"
              memory = "64Mi"
            }
            limits = {
              cpu    = "250m"
              memory = "160Mi"
            }
          }

          liveness_probe {
            http_get {
              path = "/healthz"
              port = 8080
            }
            initial_delay_seconds = 5
            period_seconds        = 10
            failure_threshold     = 3
          }

          readiness_probe {
            http_get {
              path = "/ready"
              port = 8080
            }
            initial_delay_seconds = 3
            period_seconds        = 5
            failure_threshold     = 2
          }
        }
      }
    }
  }
}

resource "kubernetes_service" "cloudpulse_web" {
  metadata {
    name      = "cloudpulse-web-service"
    namespace = kubernetes_namespace.cloudpulse.metadata[0].name
  }

  spec {
    type = "NodePort"
    selector = {
      app = "cloudpulse-web"
    }
    port {
      name        = "http"
      port        = 80
      target_port = 8080
      node_port   = var.app_node_port
    }
  }
}
