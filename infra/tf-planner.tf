# Read-only service account for `terraform plan` in CI (main branch only, via the same
# Workload Identity pool). It can read everything the plan refreshes, and write nothing.
# Secret Manager viewer is metadata only: no secret values.

resource "google_service_account" "tf_planner" {
  account_id   = "tf-planner"
  display_name = "terraform plan in CI (read-only)"
}

resource "google_project_iam_member" "tf_planner" {
  for_each = toset([
    "roles/viewer",
    "roles/iam.securityReviewer",
    "roles/secretmanager.viewer",
  ])
  project = var.project_id
  role    = each.value
  member  = google_service_account.tf_planner.member
}

resource "google_billing_account_iam_member" "tf_planner" {
  billing_account_id = var.billing_account_id
  role               = "roles/billing.viewer"
  member             = google_service_account.tf_planner.member
}

resource "google_storage_bucket_iam_member" "tf_planner_state" {
  bucket = "${var.project_id}-tfstate"
  role   = "roles/storage.objectViewer"
  member = google_service_account.tf_planner.member
}

resource "google_service_account_iam_member" "tf_planner_wif" {
  service_account_id = google_service_account.tf_planner.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repo}"
}

output "tf_planner_email" {
  value = google_service_account.tf_planner.email
}
