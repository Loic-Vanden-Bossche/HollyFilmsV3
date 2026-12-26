# Quadro P600 pour Jellyfin sur Kubernetes

HollyFilms demande à Jellyfin les flux HLS H.264. La P600 (Pascal) peut décoder le HEVC Main 10 4:2:0, convertir le HDR en SDR via CUDA et encoder le H.264. La lecture directe reste prioritaire. Voir le [guide NVIDIA de Jellyfin](https://jellyfin.org/docs/general/post-install/transcoding/hardware-acceleration/nvidia/).

## Maintenance depuis un poste indépendant

Le nœud Ubuntu héberge aussi le plan de contrôle et Codex. Prévoir un accès console, une fenêtre de maintenance, une sauvegarde de la configuration containerd et un moyen de revenir au noyau précédent. Ne pas effectuer cette étape depuis Codex. Vérifier Secure Boot avec `mokutil --sb-state` et prévoir l'inscription MOK à la console si DKMS la demande.

1. Pour Pascal, [NVIDIA fixe la dernière branche compatible à R580](https://docs.nvidia.com/datacenter/tesla/drivers/latest/cuda-toolkit-driver-and-architecture-matrix.html). Utiliser les [modules propriétaires précompilés Ubuntu](https://ubuntu.com/server/docs/how-to/graphics/install-nvidia-drivers/) correspondant au noyau de démarrage. Sur Ubuntu 24.04 avec le noyau générique 6.8, vérifier la simulation suivante avant de reprendre les mêmes paquets sans `-s`. Arrêter en cas de suppression, de changement de noyau, de DKMS, de variante `-open` ou de modification d’un service existant.

   ```bash
   apt-get -s --no-install-recommends --no-remove install \
     linux-modules-nvidia-580-server-generic "linux-modules-nvidia-580-server-$(uname -r)" \
     nvidia-headless-no-dkms-580-server nvidia-utils-580-server \
     libnvidia-encode-580-server libnvidia-decode-580-server
   ```

   Sauvegarder l’initramfs du noyau et vérifier que le noyau précédent reste disponible. Contrôler ensuite le pilote sur disque avec `modinfo nvidia`, la présence des bibliothèques CUDA, NVDEC et NVENC avec `ldconfig -p` et l’exclusion de nouveau fournie par le paquet dans l’initramfs. Garder nouveau chargé jusqu’au redémarrage.

2. Installer le [NVIDIA Container Toolkit depuis son dépôt APT officiel](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) avec une clé dédiée et une simulation APT. Sauvegarder la sortie de `containerd config dump`. Examiner `sudo nvidia-ctk runtime configure --runtime=containerd --dry-run`. Sur ce nœud, containerd 2.4.3 migre en mémoire un fichier de version 2 avec `imports = []`. Le chemin affiché par le dump ne suffit pas à valider un import. Sauvegarder `/etc/containerd/config.toml` et ajouter le bloc suivant à une copie de ce fichier si runc utilise SystemdCgroup et que le gestionnaire NVIDIA est absent.

   ```toml
   [plugins."io.containerd.grpc.v1.cri".containerd.runtimes.nvidia]
     runtime_type = "io.containerd.runc.v2"
     [plugins."io.containerd.grpc.v1.cri".containerd.runtimes.nvidia.options]
       BinaryName = "/usr/bin/nvidia-container-runtime"
       SystemdCgroup = true
   ```

   Vérifier la copie avec `containerd -c /chemin/absolu/copie.toml config dump`. Seul le gestionnaire NVIDIA doit apparaître dans la différence. Installer la copie par renommage atomique en préservant les droits, puis vérifier à nouveau le dump. En cas d’écart, restaurer le fichier original et vérifier le retour à l’état initial. Conserver le runtime par défaut et Docker inchangés. Attendre la fenêtre autorisée pour redémarrer le nœud depuis la console. Vérifier d’abord les lectures, les travaux en cours et la possibilité de reprendre la main si SSH ne revient pas.

3. Après redémarrage, contrôler `nvidia-smi` (Quadro P600), `findmnt -M /mnt/HDD3`, `kubectl get nodes`, Cilium, le DNS, Codex et les autres pods. Vérifier que les montages réels de Jellyfin correspondent à HDD3 avec `kubectl -n jellyfin exec deployment/jellyfin -c jellyfin -- df -h /config /media`. Si le pilote ou le runtime échoue, restaurer la configuration containerd sauvegardée depuis la console et garder Jellyfin en mode CPU. Si nécessaire, démarrer sur le noyau précédent depuis GRUB.

## Exposer une carte au cluster

Sur le contexte contrôlé avec `kubectl config current-context`, vérifier les RuntimeClass et les DaemonSets existants. Définir `GPU_NODE` avec le nom du nœud GPU affiché par `kubectl get nodes`. Pour ce cluster sans plugin préexistant, avec Helm et le [plugin officiel NVIDIA](https://github.com/NVIDIA/k8s-device-plugin), créer la classe du gestionnaire containerd et installer le plugin uniquement sur le nœud GPU.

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
3. Dans HollyFilms, lire un titre 4K HDR Main 10 en forçant un débit inférieur à la source. Confirmer le profil, la résolution et le transfert HDR du fichier avec FFprobe. Vérifier dans les journaux FFmpeg locaux la présence de `-hwaccel cuda`, `tonemap_cuda` pour la sortie SDR, `h264_nvenc` et une vitesse durablement supérieure à 1× hors pauses de régulation. Sur le nœud, observer `nvidia-smi dmon -s u` et la mémoire GPU. Tester un flux à la fois, puis la reprise et la recherche. Ne pas partager les URL de session.

### Réglages vérifiés sur la P600 de 2 Gio

Avec Jellyfin 12.4, le préréglage `medium` sélectionne NVENC P4. Conserver les décodeurs H.264 et HEVC, le mode de tone mapping automatique avec BT.2390, et les sorties HEVC et AV1 désactivées. Activer la régulation après 90 secondes d’avance pour limiter les écritures inutiles dans le cache HLS. Mesurer le débit pendant les périodes de travail effectif. La réservation Kubernetes donne la carte au serveur Jellyfin entier et ne limite pas le nombre de lectures concurrentes.

La qualité HollyFilms sélectionne un débit. Relever les dimensions réellement obtenues dans les statistiques du lecteur. Sur un film large, une sortie 1920 × 802 conserve le cadrage d’origine. Pour vérifier la lecture directe, utiliser un fichier pris en charge par le navigateur et confirmer le mode `DirectPlay` côté Jellyfin.

Pour diagnostiquer un démarrage lent, comparer la première lecture et la reprise avec les mêmes pistes. L’extraction des sous-titres internes peut lire tout le fichier sur HDD3. Vérifier les événements d’extraction et les temps d’attente disque, même si le tampon vidéo est rempli. Si nécessaire, essayer sans sous-titres ou avec une piste externe avant de les réactiver.

En cas de problème, restaurer les réglages Jellyfin précédents, remettre `jellyfin_nvidia_enabled = false` et vérifier un nouveau plan avant application. Si le pod ne démarre plus, rétablir d'abord le mode CPU dans Terraform puis dans Jellyfin. Conserver les volumes.
