#!/bin/bash
set -euo pipefail
exec > >(tee /var/log/cloudpulse-bootstrap.log) 2>&1

echo "[1/4] Updating system packages..."
apt-get update -y
apt-get install -y ca-certificates curl gnupg git unzip

echo "[2/4] Installing Docker & Docker Compose plugin..."
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
usermod -aG docker ubuntu
systemctl enable --now docker

echo "[3/4] Checking SSM Agent..."
snap list amazon-ssm-agent >/dev/null 2>&1 || snap install amazon-ssm-agent --classic
systemctl enable --now snap.amazon-ssm-agent.amazon-ssm-agent.service || true

%{ if install_k3s ~}
echo "[4/4] Installing K3s (Lightweight Kubernetes)..."
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="--write-kubeconfig-mode 644" sh -
mkdir -p /home/ubuntu/.kube
cp /etc/rancher/k3s/k3s.yaml /home/ubuntu/.kube/config
chown -R ubuntu:ubuntu /home/ubuntu/.kube
%{ else ~}
echo "[4/4] Skipping K3s installation (install_k3s = false)."
%{ endif ~}

mkdir -p /opt/cloudpulse
chown -R ubuntu:ubuntu /opt/cloudpulse
echo "Bootstrap complete!"
