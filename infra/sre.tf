# Read-only GCP access for the SRE agent (GitHub Actions, main branch only,
# via the same Workload Identity pool as the deployer).

resource "google_service_account" "sre_reader" {
  account_id   = "sre-reader"
  display_name = "SRE agent (read-only)"
}

resource "google_project_iam_member" "sre_reader" {
  for_each = toset([
    "roles/logging.viewer",
    "roles/run.viewer",
    "roles/monitoring.viewer",
  ])
  project = var.project_id
  role    = each.value
  member  = google_service_account.sre_reader.member
}

resource "google_service_account_iam_member" "sre_reader_wif" {
  service_account_id = google_service_account.sre_reader.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repo}"
}

output "sre_reader_email" {
  value = google_service_account.sre_reader.email
}
