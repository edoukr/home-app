# Telegram bot token for owner alerts. The value is added by hand
# (scripts/setup-telegram.ps1), never through Terraform.

resource "google_secret_manager_secret" "telegram" {
  secret_id = "TELEGRAM_BOT_TOKEN"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_iam_member" "telegram_killswitch" {
  secret_id = google_secret_manager_secret.telegram.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.killswitch.member
}

# The owner's chat id for budget alerts. Kept in Secret Manager (not tfvars) so apply
# works from any machine; created by hand (scripts/setup-telegram.ps1, or the
# telegram_chat_id_command output) and adopted here. No placeholder version.
resource "google_secret_manager_secret" "telegram_chat_id" {
  secret_id = "TELEGRAM_CHAT_ID"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

import {
  to = google_secret_manager_secret.telegram_chat_id
  id = "projects/${var.project_id}/secrets/TELEGRAM_CHAT_ID"
}

resource "google_secret_manager_secret_iam_member" "telegram_chat_id_killswitch" {
  secret_id = google_secret_manager_secret.telegram_chat_id.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.killswitch.member
}

# The app answers Telegram button taps (/api/telegram).
resource "google_secret_manager_secret_iam_member" "telegram_runtime" {
  secret_id = google_secret_manager_secret.telegram.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.runtime.member
}

# The daily summary reads ops/budget (latest spend) as the SRE reader.
resource "google_project_iam_member" "sre_reader_datastore" {
  project = var.project_id
  role    = "roles/datastore.viewer"
  member  = google_service_account.sre_reader.member
}
