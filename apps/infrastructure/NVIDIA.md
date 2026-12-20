# Quadro P600 pour Jellyfin sur Kubernetes

HollyFilms demande à Jellyfin les flux HLS H.264. La P600 (Pascal) peut décoder le HEVC Main 10 4:2:0, convertir le HDR en SDR via CUDA et encoder le H.264. La lecture directe reste prioritaire. Voir le [guide NVIDIA de Jellyfin](https://jellyfin.org/docs/general/post-install/transcoding/hardware-acceleration/nvidia/).

## Maintenance depuis un poste indépendant

Le nœud Ubuntu héberge aussi le plan de contrôle et Codex. Prévoir un accès console, une fenêtre de maintenance, une sauvegarde de la configuration containerd et un moyen de revenir au noyau précédent. Ne pas effectuer cette étape depuis Codex. Vérifier Secure Boot avec `mokutil --sb-state` et prévoir l'inscription MOK à la console si DKMS la demande.

1. Sur Ubuntu 24.04, vérifier les paquets [580 propriétaires](https://packages.ubuntu.com/noble-updates/nvidia-driver-580) adaptés à Pascal. Examiner la simulation avant toute installation et arrêter en cas de suppression ou de remplacement de services du cluster. Ne pas choisir la variante `-open`.

   ```bash
   sudo apt update
   sudo apt install --simulate linux-headers-$(uname -r) nvidia-driver-580 libnvidia-encode-580 libnvidia-decode-580
   sudo apt install linux-headers-$(uname -r) nvidia-driver-580 libnvidia-encode-580 libnvidia-decode-580
   ```

2. Installer le [NVIDIA Container Toolkit via le dépôt APT officiel](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). Vérifier que le service Kubernetes utilise bien la configuration containerd standard. Examiner `sudo nvidia-ctk runtime configure --runtime=containerd --dry-run` puis, si seul le gestionnaire NVIDIA et son import sont ajoutés, exécuter `sudo nvidia-ctk runtime configure --runtime=containerd`. Conserver le runtime par défaut et Docker inchangés. Redémarrer le nœud depuis la console pendant la maintenance, une fois le pilote et le runtime préparés. Ne pas décharger le module nouveau à chaud.
3. Vérifier `nvidia-smi` (Quadro P600), `findmnt /mnt/HDD3`, `kubectl get nodes` et la santé des pods existants avant de poursuivre. Si le pilote ou le runtime échoue, restaurer la configuration sauvegardée depuis la console et garder Jellyfin en mode CPU.

## Exposer une carte au cluster

Sur le contexte contrôlé avec `kubectl config current-context`, vérifier les RuntimeClass et les DaemonSets existants. Pour ce cluster sans plugin préexistant, avec Helm et le [plugin officiel NVIDIA](https://github.com/NVIDIA/k8s-device-plugin), créer la classe du gestionnaire containerd et installer le plugin uniquement sur le nœud GPU.

```bash
kubectl create -f - <<'YAML'
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata:
  name: nvidia
handler: nvidia
YAML
kubectl label node "${GPU_NODE:?Indiquer le nom du nœud GPU}" nvidia.com/gpu.present=true
helm install nvdp nvidia-device-plugin --repo https://nvidia.github.io/k8s-device-plugin \
  --version 0.20.2 --namespace nvidia-device-plugin --create-namespace \
  --set runtimeClassName=nvidia --set deviceListStrategy=envvar --wait
kubectl get nodes -o 'custom-columns=NODE:.metadata.name,GPU:.status.allocatable.nvidia\.com/gpu'
```

Attendre une carte disponible. Depuis la racine du dépôt, vérifier que l'image du test correspond au déploiement Jellyfin et lancer le test avant de réserver la carte au serveur. Il ne monte aucun volume et expire automatiquement.

```bash
job=$(kubectl create -f apps/infrastructure/tests/jellyfin-nvidia.yaml -o name)
kubectl -n jellyfin wait --for=condition=complete --timeout=130s "$job"
kubectl -n jellyfin logs "$job"
```

Exiger un succès avec huit images HEVC Main 10 4K converties par CUDA puis encodées par h264_nvenc. Ce contrôle vérifie la compatibilité des bibliothèques et du pilote, pas le débit en lecture réelle.

## Activer et mesurer

1. Dans les variables Terraform persistantes de production, fixer `jellyfin_nvidia_enabled = true`. Suivre le [guide du backend HollyFilms](README.md) et préparer un nouveau plan ciblé avec `terraform -chdir=apps/infrastructure plan -target=module.jellyfin.kubernetes_deployment_v1.jellyfin -out=jellyfin-gpu.tfplan`. Contrôler que seul le Deployment Jellyfin change en place, sans modification de volume. Le mode Recreate interrompt les lectures. Appliquer le plan vérifié hors lecture active, puis attendre `kubectl -n jellyfin rollout status deployment/jellyfin`.
2. Vérifier `kubectl -n jellyfin exec deployment/jellyfin -c jellyfin -- nvidia-smi`. Dans Administration → Lecture → Transcodage, relever les valeurs précédentes. Choisir NVIDIA NVENC, décodage H.264, HEVC et HEVC 10 bits, NVDEC amélioré, encodage matériel et conversion HDR vers SDR (BT.2390). Laisser AV1 et HEVC 4:2:2/4:4:4 RExt désactivés et conserver la sortie H.264. Enregistrer.
3. Dans HollyFilms, lire un titre 4K HDR Main 10 en forçant un débit inférieur à la source. Vérifier dans les journaux FFmpeg locaux la présence de `-hwaccel cuda`, `tonemap_cuda` pour la sortie SDR, `h264_nvenc` et une vitesse durablement supérieure à 1× hors pauses de régulation. Sur le nœud, observer `nvidia-smi dmon -s u` et la mémoire GPU. Tester un flux à la fois, puis la reprise et la recherche. Ne pas partager les URL de session.

En cas de problème, restaurer les réglages Jellyfin précédents, remettre `jellyfin_nvidia_enabled = false` et vérifier un nouveau plan avant application. Si le pod ne démarre plus, rétablir d'abord le mode CPU dans Terraform puis dans Jellyfin. Conserver les volumes.
