# One-time: instant Telegram buttons (✅ / ❌ on owner decisions).
# Run once after terraform apply (infra/app.tf gives the app the bot token and the
# GitHub token it starts workflows with):
#      powershell -ExecutionPolicy Bypass -File scripts\setup-telegram-webhook.ps1
# Reads the bot token from Secret Manager and never prints it.
$ErrorActionPreference = "Stop"
$project = "home-management-516617"
$region = "me-west1"

# Webhook. The secret is derived from the bot token, same as src/lib/telegram-webhook.ts.
$token = (gcloud secrets versions access latest --secret TELEGRAM_BOT_TOKEN --project $project).Trim()
$sha = [Security.Cryptography.SHA256]::Create()
$secret = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("webhook:$token")) | ForEach-Object { $_.ToString("x2") })
$number = gcloud projects describe $project --format "value(projectNumber)"
$body = @{
  url             = "https://home-app-$number.$region.run.app/api/telegram"
  secret_token    = $secret
  allowed_updates = @("message", "callback_query")
} | ConvertTo-Json
$res = Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Uri "https://api.telegram.org/bot$token/setWebhook" -Body $body
if (-not $res.ok) {
  Write-Host "Telegram refused the webhook: $($res.description)" -ForegroundColor Red
  exit 1
}
Write-Host "Done. Tap a button in Telegram: it should answer within a second." -ForegroundColor Green
