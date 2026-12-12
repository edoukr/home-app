# App tick every 5 minutes: Cloud Scheduler calls the app with an OIDC token.
# The app dispatches the build queue and the timed workflows (#802).
# Scheduler free tier covers 3 jobs per billing account (riseup-sync + cron-tick = 2).
# Nothing here runs always-on.
#
# Like riseup-sync, the service account has no project roles: the Cloud Run service is
# public and the app checks the token's email and audience itself.

resource "google_service_account" "cron_tick" {
  account_id   = "cron-tick"
  display_name = "App tick (Cloud Scheduler)"
}

resource "google_cloud_scheduler_job" "cron_tick" {
  name        = "cron-tick"
  description = "App tick every 5 minutes"
  region      = var.region
  schedule    = "*/5 * * * *"
  time_zone   = "Asia/Jerusalem"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${local.app_canonical_url}/api/cron/tick"

    oidc_token {
      service_account_email = google_service_account.cron_tick.email
      audience              = local.app_canonical_url
    }
  }

  depends_on = [google_project_service.apis]
}
