param(
  [int]$RadarrMovieId = 64,
  [int]$TmdbId = 545611,
  [long]$MaxSourceBytes = 9000000000,
  [switch]$RepairInterleave,
  [string[]]$Donor = @(
    'Everything.Everywhere.All.At.Once.2022.MULTi.VFF.1080p.HDLight.AC3.5.1.H264-LiHDL|NZBFinder (Prowlarr)|hollyfilms-vf-545611-lihdl',
    'Everything.Everywhere.All.at.Once.2022.FRENCH.1080p.WEB.H265-YOP|NZBFinder (Prowlarr)|hollyfilms-vf-545611-yop',
    'Everything.Everywhere.All.at.Once.2022.FRENCH.1080p.WEB.H264-LOST|NZBgeek (Prowlarr)|hollyfilms-vf-545611-lost-geek',
    'Everything.Everywhere.All.at.Once.2022.FRENCH.1080p.WEB.H264-LOST|NZBFinder (Prowlarr)|hollyfilms-vf-545611-lost-finder'
  )
)

$ErrorActionPreference = 'Stop'
$namespace = 'radarr'
$scriptPath = Join-Path $PSScriptRoot 'movie-audio-merge.py'
$workerHash = (Get-FileHash -LiteralPath $scriptPath -Algorithm SHA256).Hash
$inputs = @($workerHash, $RadarrMovieId, $TmdbId, $MaxSourceBytes, [bool]$RepairInterleave) + $Donor | ConvertTo-Json -Compress
$hash = [Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($inputs))
$revision = [Convert]::ToHexString($hash).Substring(0, 8).ToLowerInvariant()
$name = "hollyfilms-audio-$TmdbId-$revision"
$deployment = kubectl -n hollyfilms-v3 get deployment hollyfilms -o json | ConvertFrom-Json -Depth 40
$image = ($deployment.spec.template.spec.containers | Where-Object name -eq 'api').image
if ($LASTEXITCODE -ne 0 -or $image -notmatch '@sha256:[a-f0-9]{64}$') { throw 'Could not resolve the deployed HollyFilms API image.' }
$existing = kubectl -n $namespace get job $name --ignore-not-found -o json
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect existing jobs.' }
if ($existing) {
  $status = ($existing | ConvertFrom-Json).status
  if ($status.conditions | Where-Object { $_.type -eq 'Failed' -and $_.status -eq 'True' }) {
    throw "Job $name failed. See kubectl -n $namespace logs job/$name."
  }
  Write-Output "job.batch/$name"
  return
}

$workerArgs = @('/worker/movie-audio-merge.py', '--movie', [string]$RadarrMovieId, '--tmdb', [string]$TmdbId, '--max-donor-bytes', [string]$MaxSourceBytes)
if ($RepairInterleave) { $workerArgs += '--repair-interleave' }
foreach ($entry in $Donor) {
  $parts = $entry.Split('|')
  if ($parts.Count -ne 3 -or !$parts[0] -or !$parts[1] -or $parts[2] -notmatch "^hollyfilms-vf-$TmdbId-[a-z0-9-]+$") { throw 'Source must be TITLE|INDEXER|JOB and use the movie-specific staging prefix.' }
  $workerArgs += @('--donor') + $parts
}

$sabRead = @'
set -eu
exec sed -n 's/^api_key = \(.*\)$/\1/p' /config/sabnzbd.ini
'@
$sabKey = (($sabRead -replace [char]13, '') + [char]10) | kubectl exec -i -n sabnzbd deploy/sabnzbd -c sabnzbd -- sh
if ($LASTEXITCODE -ne 0 -or $sabKey -notmatch '^[a-zA-Z0-9]+$') { throw 'Could not load the SABnzbd API key.' }
$jellyfinKey = kubectl exec -n hollyfilms-v3 deploy/hollyfilms -c api -- node -e 'process.stdout.write((process.env.JELLYFIN_API_KEY || "").trim())'
if ($LASTEXITCODE -ne 0 -or $jellyfinKey -notmatch '^[a-zA-Z0-9]+$') { throw 'Could not load the Jellyfin API key.' }

@{
  apiVersion = 'v1'; kind = 'Secret'; metadata = @{ name = $name; namespace = $namespace }
  type = 'Opaque'; stringData = @{ SAB_API_KEY = $sabKey; JELLYFIN_API_KEY = $jellyfinKey }
} | ConvertTo-Json -Depth 8 -Compress | kubectl apply --server-side -f -
if ($LASTEXITCODE -ne 0) { throw 'Could not configure the job credentials.' }
kubectl -n $namespace create configmap $name "--from-file=movie-audio-merge.py=$scriptPath" --dry-run=client -o json | kubectl apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Could not publish the worker ConfigMap.' }

$registrySecretNames = @()
foreach ($entry in $deployment.spec.template.spec.imagePullSecrets) {
  $registry = kubectl -n hollyfilms-v3 get secret $entry.name -o json | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0 -or !$registry.data) { throw 'Could not load the private registry credentials.' }
  $registryName = "$name-registry-$($registrySecretNames.Count)"
  @{
    apiVersion='v1'; kind='Secret'; metadata=@{name=$registryName;namespace=$namespace}
    type=$registry.type; data=$registry.data
  } | ConvertTo-Json -Depth 8 -Compress | kubectl apply --server-side -f -
  if ($LASTEXITCODE -ne 0) { throw 'Could not configure the private registry credentials.' }
  $registrySecretNames += $registryName
}

$volumes = @(
  @{name='media'; persistentVolumeClaim=@{claimName='radarr-media'}},
  @{name='downloads'; persistentVolumeClaim=@{claimName='radarr-downloads'; readOnly=$true}},
  @{name='radarr-config'; persistentVolumeClaim=@{claimName='radarr-config'; readOnly=$true}},
  @{name='worker'; configMap=@{name=$name}},
  @{name='tmp'; emptyDir=@{}}, @{name='tools'; emptyDir=@{}}
)
$mounts = @(
  @{name='media'; mountPath='/media'}, @{name='downloads'; mountPath='/downloads'; readOnly=$true},
  @{name='radarr-config'; mountPath='/radarr-config'; readOnly=$true},
  @{name='worker'; mountPath='/worker'; readOnly=$true}, @{name='tmp'; mountPath='/tmp'},
  @{name='tools'; mountPath='/tools'; readOnly=$true}
)
$installTool = @'
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends mkvtoolnix
mkdir -p /tools/lib
cp /usr/bin/mkvmerge /tools/mkvmerge.real
ldd /usr/bin/mkvmerge | awk '{for(i=1;i<=NF;i++) if($i ~ /^\//) print $i}' | while read -r f; do
  cp -L "$f" /tools/lib/
done
cat >/tools/mkvmerge <<'LAUNCH'
#!/bin/sh
set -eu
set -- /tools/lib/ld-linux*.so.* "$@"
loader=$1
shift
exec "$loader" --library-path /tools/lib /tools/mkvmerge.real "$@"
LAUNCH
chmod 755 /tools/mkvmerge
/tools/mkvmerge --version
'@
$job = @{
  apiVersion='batch/v1'; kind='Job'; metadata=@{name=$name;namespace=$namespace}
  spec=@{
    backoffLimit=1; activeDeadlineSeconds=21600; ttlSecondsAfterFinished=86400
    template=@{spec=@{
      restartPolicy='Never'; automountServiceAccountToken=$false
      imagePullSecrets=@($registrySecretNames | ForEach-Object {@{name=$_}})
      securityContext=@{runAsNonRoot=$true;runAsUser=1000;runAsGroup=1000;seccompProfile=@{type='RuntimeDefault'}}
      volumes=$volumes
      initContainers=@(@{
        name='mkvtoolnix'; image=$image; command=@('/bin/sh','-ec', ($installTool -replace [char]13,''))
        securityContext=@{runAsNonRoot=$false;runAsUser=0;runAsGroup=0;allowPrivilegeEscalation=$false}
        volumeMounts=@(@{name='tools';mountPath='/tools'})
      })
      containers=@(@{
        name='merge'; image=$image; command=@('/opt/subtitle-sync/bin/python', '-u'); args=$workerArgs
        envFrom=@(@{secretRef=@{name=$name}}); volumeMounts=$mounts
        securityContext=@{allowPrivilegeEscalation=$false;readOnlyRootFilesystem=$true;capabilities=@{drop=@('ALL')}}
        resources=@{requests=@{cpu='250m';memory='192Mi'};limits=@{cpu='2';memory='768Mi'}}
      })
    }}
  }
}
$job | ConvertTo-Json -Depth 20 -Compress | kubectl create -f -
if ($LASTEXITCODE -ne 0) { throw 'Could not start the audio merge job.' }

# Let Kubernetes remove the job credentials and script when the job is removed.
$created = kubectl -n $namespace get job $name -o json | ConvertFrom-Json
$owner = @{apiVersion='batch/v1';kind='Job';name=$name;uid=$created.metadata.uid}
$patch = @{metadata=@{ownerReferences=@($owner)}} | ConvertTo-Json -Depth 8 -Compress
foreach ($resource in @('secret', 'configmap')) {
  kubectl -n $namespace patch $resource $name --type=merge --patch $patch -o name
  if ($LASTEXITCODE -ne 0) { throw "Could not attach $resource to the job." }
}
foreach ($registryName in $registrySecretNames) {
  kubectl -n $namespace patch secret $registryName --type=merge --patch $patch -o name
  if ($LASTEXITCODE -ne 0) { throw 'Could not attach the registry credentials to the job.' }
}
