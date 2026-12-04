# RiseUp sync every 10 minutes: Cloud Scheduler calls the app with an OIDC token.
# Scheduler free tier covers 3 jobs. Nothing here runs always-on.

resource "google_service_account" "riseup_sync" {
  account_id   = "riseup-sync"
  display_name = "RiseUp sync (Cloud Scheduler)"
}

resource "google_cloud_scheduler_job" "riseup_sync" {
  name        = "riseup-sync"
  description = "RiseUp sync every 10 minutes"
  region      = var.region
  schedule    = "*/10 * * * *"
  time_zone   = "Asia/Jerusalem"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "${local.app_canonical_url}/api/riseup/sync"

    oidc_token {
      service_account_email = google_service_account.riseup_sync.email
      audience              = local.app_canonical_url
    }
  }

  depends_on = [google_project_service.apis]
}

locals {
  app_canonical_url = "https://home-app-${data.google_project.this.number}.${var.region}.run.app"
}
