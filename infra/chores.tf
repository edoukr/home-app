# Chores morning notification at 07:30 Israel time: Cloud Scheduler calls the app with an OIDC token.
# Scheduler free tier covers 3 jobs (we have 2: riseup-sync, chores-morning).

resource "google_service_account" "chores_morning" {
  account_id   = "chores-morning"
  display_name = "Chores morning notification (Cloud Scheduler)"
}

resource "google_cloud_scheduler_job" "chores_morning" {
  name        = "chores-morning"
  description = "Chores morning notification at 07:30"
  region      = var.region
  schedule    = "30 7 * * *"
  time_zone   = "Asia/Jerusalem"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${local.app_canonical_url}/api/chores/morning"

    oidc_token {
      service_account_email = google_service_account.chores_morning.email
      audience              = local.app_canonical_url
    }
  }

  depends_on = [google_project_service.apis]
}
