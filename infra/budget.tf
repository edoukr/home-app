# Budget: email at 50% / 90%, and at 100% a function disables billing
# on the project (hard stop). Budget data can lag a few hours.

resource "google_pubsub_topic" "budget" {
  name       = "budget-alerts"
  depends_on = [google_project_service.apis]
}

resource "google_billing_budget" "monthly" {
  billing_account = var.billing_account_id
  display_name    = "home-app monthly"

  budget_filter {
    projects = ["projects/${data.google_project.this.number}"]
  }

  amount {
    specified_amount {
      currency_code = "ILS"
      units         = tostring(var.monthly_budget_ils)
    }
  }

  threshold_rules { threshold_percent = 0.25 }
  threshold_rules { threshold_percent = 0.5 }
  threshold_rules { threshold_percent = 0.9 }
  threshold_rules { threshold_percent = 1.0 }

  all_updates_rule {
    pubsub_topic                   = google_pubsub_topic.budget.id
    disable_default_iam_recipients = false
  }
}

resource "google_service_account" "killswitch" {
  account_id   = "billing-killswitch"
  display_name = "Disables billing when budget is hit"
}

resource "google_project_iam_member" "killswitch" {
  for_each = toset([
    "roles/billing.projectManager",  # unlink billing
    "roles/datastore.user",          # keep latest spend in ops/budget
    "roles/logging.logWriter",       # build + runtime logs
    "roles/artifactregistry.writer", # function build output
    "roles/storage.objectViewer",    # read function source
    "roles/eventarc.eventReceiver",
    "roles/run.invoker",
    "roles/serviceusage.serviceUsageConsumer", # needed to create the trigger
  ])
  project = var.project_id
  role    = each.value
  member  = google_service_account.killswitch.member
}

data "archive_file" "killswitch" {
  type        = "zip"
  source_dir  = "${path.module}/killswitch"
  output_path = "${path.module}/.terraform/killswitch.zip"
}

resource "google_storage_bucket" "functions" {
  name                        = "${var.project_id}-functions"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
}

resource "google_storage_bucket_object" "killswitch" {
  name   = "killswitch-${data.archive_file.killswitch.output_md5}.zip"
  bucket = google_storage_bucket.functions.name
  source = data.archive_file.killswitch.output_path
}

resource "google_cloudfunctions2_function" "killswitch" {
  name     = "billing-killswitch"
  location = var.region

  build_config {
    runtime         = "nodejs22"
    entry_point     = "killswitch"
    service_account = google_service_account.killswitch.id
    source {
      storage_source {
        bucket = google_storage_bucket.functions.name
        object = google_storage_bucket_object.killswitch.name
      }
    }
  }

  service_config {
    max_instance_count    = 1
    available_memory      = "256Mi"
    service_account_email = google_service_account.killswitch.email
    # Set explicitly so the old plain TELEGRAM_CHAT_ID is removed: with the attribute
    # left out, the provider keeps whatever plain env vars are live. LOG_EXECUTION_ID
    # is added by Cloud Functions itself.
    environment_variables = {
      LOG_EXECUTION_ID = "true"
    }
    secret_environment_variables {
      key        = "TELEGRAM_CHAT_ID"
      project_id = var.project_id
      secret     = google_secret_manager_secret.telegram_chat_id.secret_id
      version    = "latest"
    }
    secret_environment_variables {
      key        = "TELEGRAM_BOT_TOKEN"
      project_id = var.project_id
      secret     = google_secret_manager_secret.telegram.secret_id
      version    = "latest"
    }
  }

  event_trigger {
    trigger_region        = var.region
    event_type            = "google.cloud.pubsub.topic.v1.messagePublished"
    pubsub_topic          = google_pubsub_topic.budget.id
    retry_policy          = "RETRY_POLICY_RETRY"
    service_account_email = google_service_account.killswitch.email
  }

  depends_on = [
    google_project_iam_member.killswitch,
    google_secret_manager_secret_iam_member.telegram_killswitch,
    google_secret_manager_secret_iam_member.telegram_chat_id_killswitch,
  ]
}
