output "app_url" {
  value = google_cloud_run_v2_service.app.uri
}

output "wif_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "deployer_email" {
  value = google_service_account.deployer.email
}

output "registry" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
}

output "riseup_pat_command" {
  description = "Run this to set or renew the RiseUp token. The token is read from stdin."
  value       = "gcloud secrets versions add RISEUP_PAT --project=${var.project_id} --data-file=-"
}

output "ha_lights_command" {
  description = "Run this to set the Home Assistant light ids (JSON of light key to entity id). The JSON is read from stdin."
  value       = "gcloud secrets versions add HA_LIGHTS --project=${var.project_id} --data-file=-"
}

output "ha_token_command" {
  description = "Run this to set or renew the Home Assistant token. The token is read from stdin."
  value       = "gcloud secrets versions add HA_TOKEN --project=${var.project_id} --data-file=-"
}
