variable "project_id" {
  type    = string
  default = "home-management-516617"
}

variable "region" {
  type    = string
  default = "me-west1"
}

variable "billing_account_id" {
  type    = string
  default = "017FF2-E2C850-B6F90D"
}

variable "github_repo" {
  description = "owner/name allowed to deploy via Workload Identity Federation"
  type        = string
  default     = "edoukr/home-app"
}

variable "allowed_emails" {
  description = "Comma-separated Google accounts allowed to sign in"
  type        = string
}

variable "admin_emails" {
  description = "Comma-separated Google accounts that see ניהול (the rest get the everyday home)"
  type        = string
}

variable "monthly_budget_ils" {
  description = "Billing is disabled when spend reaches this amount (ILS, the billing account currency). ~ $20."
  type        = number
  default     = 75
}

variable "telegram_chat_id" {
  description = "Owner's Telegram chat id for alerts (set in terraform.tfvars)"
  type        = string
  default     = ""
}
