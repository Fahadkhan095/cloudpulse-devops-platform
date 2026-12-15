# CloudPulse: End-to-End DevOps & Real-Time Observability Platform

A complete, production-style DevOps project combining **Docker**, **Kubernetes**, **Terraform**, **Ansible**, **Prometheus**, and **Grafana** with a **real-time SSE monitoring web application**.

---

## 🏗️ Architecture

```
                         [ User Browser ]
            ┌───────────────────┼───────────────────┐
            ▼                   ▼                   ▼
   [ CloudPulse Web UI ]  [ Prometheus UI ]  [ Grafana Dashboard ]
    (:8080 / :30095)       (:9090 / :30091)     (:3000 / :30092)
            │                   ▲                   ▲
     SSE 1s Stream              │ Scrapes /metrics  │ PromQL Queries
            │                   │ (every 5s)        │
            └──────────► [ K8s Pods (cloudpulse) ] ─┘
                         (cloudpulse-web replicas)
                                ▲
         ┌──────────────────────┼──────────────────────┐
         │                      │                      │
   [ Docker ]            [ Terraform IaC ]       [ Ansible ]
 (Alpine Image &       (Provisions Namespace,   (Builds Image,
  Compose Stack)        App, Prom, Grafana)     Deploys & Tests)
```

---

## 📁 Project Structure

```
cloudpulse-devops-platform/
├── Dockerfile                        # Node 20 Alpine non-root container
├── docker-compose.yml                # Local App + Prometheus + Grafana stack
├── app/
│   ├── server.js                     # HTTP server + SSE (/api/stream) + Prometheus (/metrics)
│   └── public/
│       ├── index.html                # Real-time monitoring & chaos dashboard UI
│       ├── style.css                 # Modern responsive dark theme
│       └── app.js                    # Live SSE client + HTML5 Canvas real-time charts
├── monitoring/
│   ├── prometheus/prometheus.yml     # Scrape configuration
│   └── grafana/
│       ├── provisioning/             # Auto-configured Prometheus datasource & dashboards
│       └── dashboards/
│           └── cloudpulse-dashboard.json  # Pre-built 9-panel Grafana dashboard
├── k8s/
│   ├── 00-namespace.yaml             # 'cloudpulse' namespace
│   ├── 01-app.yaml                   # Web Deployment, ConfigMap, Probes, NodePort (30095)
│   ├── 02-prometheus.yaml            # Prometheus + RBAC pod discovery + NodePort (30091)
│   ├── 03-grafana.yaml               # Grafana + provisioned dashboard + NodePort (30092)
│   └── 04-hpa.yaml                   # HorizontalPodAutoscaler (2 to 6 replicas)
├── terraform/
│   ├── providers.tf                  # HashiCorp Kubernetes provider
│   ├── variables.tf                  # Configurable cluster/replicas/ports
│   ├── main.tf                       # Namespace, ConfigMap, App Deployment & Service
│   ├── monitoring.tf                 # Prometheus RBAC/Deployment + Grafana Provisioning
│   └── outputs.tf                    # Outputs service URLs
└── ansible/
    ├── ansible.cfg
    ├── inventory/hosts.ini
    └── playbooks/
        ├── 01-build-and-load.yml     # Docker build & Minikube image load
        ├── 02-deploy-stack.yml       # Deploy K8s stack & wait for rollout
        └── 03-verify-and-traffic.yml # Health check & traffic smoke test
```

---

## 🚀 Step-by-Step Deployment Guide (Standard Commands)

Navigate into the project directory in **Bash**:
```bash
cd /c/Users/fahad/.gemini/antigravity/scratch/cloudpulse-devops-platform
```

---

### Step 1: Run Locally with Docker Compose (Fastest)
Test the **Website + Prometheus + Grafana** locally using Docker:
```bash
docker compose up -d --build
```
Open in your browser:
- **CloudPulse Real-Time Website**: http://localhost:8080
- **Prometheus UI**: http://localhost:9090
- **Grafana Dashboard**: http://localhost:3000 *(pre-loaded with CloudPulse Dashboard, login: `admin` / `admin`)*

Stop when done:
```bash
docker compose down
```

---

### Step 2: Deploy to Kubernetes (Minikube or Docker Desktop)
1. Ensure Kubernetes is running (`minikube start --driver=docker` or Docker Desktop Kubernetes enabled).
2. Build the Docker image (and load into Minikube if using Minikube):
   ```bash
   docker build -t cloudpulse-web:latest .

   # Run this only if using Minikube:
   minikube image load cloudpulse-web:latest
   ```
3. Apply all Kubernetes manifests:
   ```bash
   kubectl apply -f k8s/
   ```
4. Wait for pods to be ready and check status:
   ```bash
   kubectl get pods,svc -n cloudpulse -o wide
   ```
5. Forward ports to access all 3 UIs locally (run in separate terminals or background):
   ```bash
   kubectl port-forward svc/cloudpulse-web-service 8080:80 -n cloudpulse &
   kubectl port-forward svc/prometheus-service 9090:9090 -n cloudpulse &
   kubectl port-forward svc/grafana-service 3000:3000 -n cloudpulse &
   ```
   Open:
   - **Web App**: http://localhost:8080 *(NodePort: `:30095`)*
   - **Prometheus**: http://localhost:9090 *(NodePort: `:30091`)*
   - **Grafana**: http://localhost:3000 *(NodePort: `:30092`)*

Cleanup Kubernetes:
```bash
kubectl delete namespace cloudpulse
```

---

### Step 3: Provision Infrastructure with Terraform
*(Make sure `cloudpulse` namespace is deleted first if you ran Step 2)*
```bash
docker build -t cloudpulse-web:latest .
# If using Minikube: minikube image load cloudpulse-web:latest

cd terraform
terraform init
terraform plan
terraform apply -auto-approve
```
Destroy Terraform-managed resources when done:
```bash
terraform destroy -auto-approve
```

---

### Step 4: Automate with Ansible Playbooks (WSL / Linux / macOS)
```bash
cd ansible
ansible-playbook playbooks/01-build-and-load.yml
ansible-playbook playbooks/02-deploy-stack.yml

# Verify health & send sample traffic:
ansible-playbook playbooks/03-verify-and-traffic.yml \
  -e "app_url=http://localhost:8080 prometheus_url=http://localhost:9090 grafana_url=http://localhost:3000"
```

---

### Step 5: Deploy & Run on AWS EC2
The `terraform-ec2/` module provisions an Ubuntu 24.04 EC2 instance (`t3.medium`, encrypted `gp3` EBS, IMDSv2 enforced with hop limit 2 for containers, SSM Session Manager IAM profile, and Security Group scoped to your IP) and automatically installs **Docker**, **Docker Compose**, and **K3s (Kubernetes)** on boot.

#### 5A. Provision EC2 with Terraform
```bash
# 1. Make sure AWS CLI is authenticated:
aws sts get-caller-identity

# 2. Provision EC2 scoped to your public IP:
cd /c/Users/fahad/.gemini/antigravity/scratch/cloudpulse-devops-platform/terraform-ec2
terraform init
terraform apply -var="allowed_cidr=$(curl -s https://checkip.amazonaws.com)/32" -auto-approve
```
Note the outputs (`public_ip`, `ssm_connect_command`, and URLs).

#### 5B. Deploy Stack onto EC2
**Method 1 — Via Ansible from your machine (requires `key_name` + SSH):**
```bash
cd /c/Users/fahad/.gemini/antigravity/scratch/cloudpulse-devops-platform/ansible
cp inventory/ec2.ini.example inventory/ec2.ini
# Edit inventory/ec2.ini with your EC2 public IP and .pem key path

# Deploy Kubernetes (K3s) stack:
ansible-playbook -i inventory/ec2.ini playbooks/04-deploy-ec2.yml

# Or deploy Docker Compose stack:
ansible-playbook -i inventory/ec2.ini playbooks/04-deploy-ec2.yml -e "deploy_mode=compose"
```

**Method 2 — Directly inside EC2 (via AWS SSM Session Manager or SSH):**
```bash
# Connect via SSM (output by Terraform):
aws ssm start-session --target <INSTANCE_ID> --region us-east-1

# Copy project files (or git clone your repo) into /opt/cloudpulse, then:
cd /opt/cloudpulse
docker build -t cloudpulse-web:latest .

# Option A: Run with K3s (Kubernetes):
docker save cloudpulse-web:latest | sudo k3s ctr images import -
kubectl apply -f k8s/
kubectl get pods,svc -n cloudpulse

# Option B: Run with Docker Compose:
docker compose up -d --build
```

Access from your browser using the EC2 Public IP:
- **K3s NodePorts**: Web `http://<EC2_PUBLIC_IP>:30095`, Prometheus `http://<EC2_PUBLIC_IP>:30091`, Grafana `http://<EC2_PUBLIC_IP>:30092`
- **Docker Compose**: Web `http://<EC2_PUBLIC_IP>:8080`, Prometheus `http://<EC2_PUBLIC_IP>:9090`, Grafana `http://<EC2_PUBLIC_IP>:3000`

Destroy EC2 resources when finished to avoid AWS charges:
```bash
cd /c/Users/fahad/.gemini/antigravity/scratch/cloudpulse-devops-platform/terraform-ec2
terraform destroy -var="allowed_cidr=$(curl -s https://checkip.amazonaws.com)/32" -auto-approve
```

---

## 🧪 Real-Time Monitoring & Chaos Experiments

1. Open the **CloudPulse Website** (`http://localhost:8080`) and **Grafana** (`http://localhost:3000`) side-by-side.
2. On the website, click **▶ Start Auto-Traffic** or **Burst 60 Orders**.
   - Watch the **live Canvas charts** on the website react within 1 second via SSE.
   - Watch **Grafana's RPS, Orders, Revenue, and P95 Latency** panels climb every 5 seconds.
3. Click **+400ms Latency**, **Inject 5x HTTP 500**, or **Trigger CPU Spike** on the website:
   - Watch **P95 Latency**, **Error Rate**, and **CPU %** spike across both the website and Grafana.
4. Click **Fail K8s Liveness** (in Kubernetes) and watch `kubectl get pods -n cloudpulse -w` automatically restart the pod.
5. Check **Prometheus Targets** at http://localhost:9090/targets to confirm Prometheus is scraping all pod replicas (`UP`).
