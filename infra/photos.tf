# Private bucket for project photos. Served only through signed URLs or the app's own route.
resource "google_storage_bucket" "photos" {
  name                        = "${var.project_id}-photos"
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = false
  }

  # Temporary uploads are cleaned up after a day.
  lifecycle_rule {
    condition {
      age            = 1
      matches_prefix = ["tmp/"]
    }
    action {
      type = "Delete"
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_storage_bucket_iam_member" "runtime_photos" {
  bucket = google_storage_bucket.photos.name
  role   = "roles/storage.objectAdmin"
  member = google_service_account.runtime.member
}

# Lets the runtime sign URLs as itself (iam.serviceAccounts.signBlob). Only on itself.
resource "google_service_account_iam_member" "runtime_signs_for_itself" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = google_service_account.runtime.member
}
