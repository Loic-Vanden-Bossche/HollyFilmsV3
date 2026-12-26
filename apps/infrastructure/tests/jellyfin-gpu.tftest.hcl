mock_provider "kubernetes" {}

variables {
  jellyfin_version        = "12.4ubu2604-ls60"
  hostname                = "jellyfin.example.org"
  nginx_ingress_class     = "nginx"
  certificate_issuer_name = "test"
  puid                    = 1000
  pgid                    = 1000
  home_defaults_api_key   = "test-only"
  enhanced_version        = "test"
  enhanced_checksum       = "test"
  file_transform_version  = "test"
  file_transform_checksum = "test"
  tweaks_version          = "test"
  tweaks_checksum         = "test"
}

run "cpu_default" {
  command = plan
  module { source = "./jellyfin" }

  assert {
    condition = alltrue([for pod in kubernetes_deployment_v1.jellyfin.spec[0].template[0].spec :
      pod.runtime_class_name == null && alltrue([for c in pod.container :
        !contains(keys(c.resources[0].limits), "nvidia.com/gpu") &&
        !contains(keys(c.resources[0].requests), "nvidia.com/gpu") &&
        alltrue([for e in c.env : !startswith(e.name, "NVIDIA_")])
      ])
    ])
    error_message = "Default installations must work without the NVIDIA runtime."
  }
}

run "gpu_only_for_jellyfin" {
  command = plan
  module { source = "./jellyfin" }
  variables { nvidia_enabled = true }

  assert {
    condition = alltrue([for pod in kubernetes_deployment_v1.jellyfin.spec[0].template[0].spec :
      pod.runtime_class_name == "nvidia" && length(pod.container) == 2 &&
      alltrue([for c in pod.container :
        c.name == "jellyfin" ? (
          c.resources[0].requests["nvidia.com/gpu"] == "1" &&
          c.resources[0].limits["nvidia.com/gpu"] == "1" &&
          c.resources[0].limits.memory == "4Gi" &&
          anytrue([for e in c.env : e.name == "NVIDIA_DRIVER_CAPABILITIES" && e.value == "compute,video,utility"])
          ) : (
          !contains(keys(c.resources[0].limits), "nvidia.com/gpu") &&
          !contains(keys(c.resources[0].requests), "nvidia.com/gpu") &&
          anytrue([for e in c.env : e.name == "NVIDIA_VISIBLE_DEVICES" && e.value == "void"])
        )
      ])
    ])
    error_message = "Only Jellyfin should receive one GPU and the video, utility and CUDA libraries."
  }
}
