resource "google_artifact_registry_repository" "app" {
  repository_id = "home-app"
  format        = "DOCKER"
  location      = var.region

  # Keep storage under the 0.5 GB free tier.
  cleanup_policies {
    id     = "keep-last-5"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }
  cleanup_policies {
    id     = "delete-rest"
    action = "DELETE"
    condition {
      tag_state = "ANY"
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_firestore_database" "default" {
  name        = "(default)"
  location_id = var.region
  type        = "FIRESTORE_NATIVE"

  depends_on = [google_project_service.apis]
}

resource "google_service_account" "runtime" {
  account_id   = "home-app-runtime"
  display_name = "home-app Cloud Run runtime"
}

resource "google_project_iam_member" "runtime_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = google_service_account.runtime.member
}

# Gemini on Vertex AI, called as the runtime service account (no API key).
resource "google_project_iam_member" "runtime_vertex" {
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = google_service_account.runtime.member
}

# Read Cloud Monitoring metrics for the admin monitoring page.
resource "google_project_iam_member" "runtime_monitoring" {
  project = var.project_id
  role    = "roles/monitoring.viewer"
  member  = google_service_account.runtime.member
}

resource "random_password" "auth_secret" {
  length  = 48
  special = false
}

resource "random_password" "mail_ingest_key" {
  length  = 48
  special = false
}

resource "google_secret_manager_secret" "app" {
  for_each  = toset(["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "RISEUP_PAT", "MAIL_INGEST_KEY", "GITHUB_FEEDBACK_TOKEN", "HA_TOKEN", "HA_LIGHTS", "TMDB_TOKEN", "MEDIA_BRIDGE_TOKEN", "ALLOWED_EMAILS", "ADMIN_EMAILS"])
  secret_id = each.value
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

# HA_TOKEN was created by hand in the console with the real token as its first
# version, so Terraform adopts it instead of creating it.
import {
  to = google_secret_manager_secret.app["HA_TOKEN"]
  id = "projects/${var.project_id}/secrets/HA_TOKEN"
}

# TMDB_TOKEN (TMDB "API Read Access Token") was also created by hand with the real
# token as version 1. No placeholder version: it would become "latest".
import {
  to = google_secret_manager_secret.app["TMDB_TOKEN"]
  id = "projects/${var.project_id}/secrets/TMDB_TOKEN"
}

# ALLOWED_EMAILS / ADMIN_EMAILS (comma-separated Google accounts: who may sign in, and
# who sees ניהול) are personal data, so they live only in Secret Manager, never in the
# repo or a tfvars file. They are created by hand with the real lists as version 1
# (see the allowlist_secrets_command output) and adopted here. No placeholder version:
# it would become "latest" and lock everyone out.
import {
  to = google_secret_manager_secret.app["ALLOWED_EMAILS"]
  id = "projects/${var.project_id}/secrets/ALLOWED_EMAILS"
}

import {
  to = google_secret_manager_secret.app["ADMIN_EMAILS"]
  id = "projects/${var.project_id}/secrets/ADMIN_EMAILS"
}

resource "random_password" "media_bridge_token" {
  length  = 48
  special = false
}

# Read by the media bridge on the home PC when it is set up.
resource "google_secret_manager_secret_version" "media_bridge_token" {
  secret      = google_secret_manager_secret.app["MEDIA_BRIDGE_TOKEN"].id
  secret_data = random_password.media_bridge_token.result
}

resource "google_secret_manager_secret_version" "auth_secret" {
  secret      = google_secret_manager_secret.app["AUTH_SECRET"].id
  secret_data = random_password.auth_secret.result
}

# Sent by the Gmail Apps Script in a header.
resource "google_secret_manager_secret_version" "mail_ingest_key" {
  secret      = google_secret_manager_secret.app["MAIL_INGEST_KEY"].id
  secret_data = random_password.mail_ingest_key.result
}

# OAuth clients for personal accounts can't be created by API, so the real
# AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET / RISEUP_PAT / GITHUB_FEEDBACK_TOKEN / HA_TOKEN
# values are added by hand as new versions. So is HA_LIGHTS: the Home Assistant ids of
# the lights, JSON of light key to entity id (src/lib/smart-home-lights.ts). The ids
# carry part of each bulb's MAC address, so they stay out of the repo.
# These placeholders only let Cloud Run start before that. HA_TOKEN has none: it
# already holds the real token, and a placeholder would become "latest".
resource "google_secret_manager_secret_version" "oauth_placeholder" {
  for_each    = toset(["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "RISEUP_PAT", "GITHUB_FEEDBACK_TOKEN", "HA_LIGHTS"])
  secret      = google_secret_manager_secret.app[each.value].id
  secret_data = "unset"

  lifecycle {
    ignore_changes = [secret_data, enabled]
  }
}

resource "google_secret_manager_secret_iam_member" "runtime" {
  for_each  = google_secret_manager_secret.app
  secret_id = each.value.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.runtime.member
}

resource "google_cloud_run_v2_service" "app" {
  name                = "home-app"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false

  template {
    service_account = google_service_account.runtime.email

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      # Real image is set by the deploy workflow.
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      resources {
        limits            = { cpu = "1", memory = "512Mi" }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      env {
        name  = "AUTH_TRUST_HOST"
        value = "true"
      }
      # Cloud Run doesn't pass the public host to the container, so tell
      # Auth.js the canonical URL (must match the OAuth redirect URI).
      env {
        name  = "AUTH_URL"
        value = "https://home-app-${data.google_project.this.number}.${var.region}.run.app"
      }
      env {
        name  = "VERTEX_LOCATION"
        value = "global"
      }
      # Home Assistant, through the ha-proxy service (Tailscale to the house).
      env {
        name  = "HA_URL"
        value = "https://ha-proxy-${data.google_project.this.number}.${var.region}.run.app"
      }

      # Telegram button taps arrive at /api/telegram (owner decisions, see build-queue.yml).
      env {
        name = "TELEGRAM_BOT_TOKEN"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.telegram.secret_id
            version = "latest"
          }
        }
      }

      # Starting workflows (/api/cron/tick, Telegram answers) uses the same GitHub token
      # as feedback issues: one fine-grained token for this repo with Issues and Actions
      # read/write, so there is no second token to make by hand.
      env {
        name = "GITHUB_DISPATCH_TOKEN"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.app["GITHUB_FEEDBACK_TOKEN"].secret_id
            version = "latest"
          }
        }
      }

      dynamic "env" {
        for_each = google_secret_manager_secret.app
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = env.value.secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      template[0].revision,
      template[0].labels,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_iam_member.runtime,
    google_secret_manager_secret_iam_member.telegram_runtime,
    google_secret_manager_secret_version.auth_secret,
    google_secret_manager_secret_version.mail_ingest_key,
    google_secret_manager_secret_version.oauth_placeholder,
  ]
}

# The app does its own Google login + allowlist, so the URL is public.
resource "google_cloud_run_v2_service_iam_member" "public" {
  name     = google_cloud_run_v2_service.app.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
