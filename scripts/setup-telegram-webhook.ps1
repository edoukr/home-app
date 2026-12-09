# One-time: instant Telegram buttons (✅ / ❌ on owner decisions).
# 1. Create a GitHub fine-grained token: github.com/settings/personal-access-tokens/new
#    Repository access: only edoukr/home-app. Permissions: Actions -> Read and write.
# 2. Copy the token, then run:
#      powershell -ExecutionPolicy Bypass -File scripts\setup-telegram-webhook.ps1
# Reads the GitHub token from the clipboard and the bot token from Secret Manager.
# Never prints either one.
$ErrorActionPreference = "Stop"
$project = "home-management-516617"
$region = "me-west1"

$pat = ((Get-Clipboard -Raw) -replace '\s', '')
if ($pat -notmatch '^github_pat_[A-Za-z0-9_]{30,}$') {
  Write-Host "The clipboard doesn't look like a GitHub fine-grained token (github_pat_...). Copy it and try again." -ForegroundColor Red
  exit 1
}

# What infra/app.tf and infra/telegram.tf describe, done with gcloud (terraform apply is
# blocked on this PC by Windows App Control). Safe to run again.
$runtime = "serviceAccount:home-app-runtime@$project.iam.gserviceaccount.com"
$ErrorActionPreference = "Continue"
gcloud secrets describe GITHUB_DISPATCH_TOKEN --project $project 2>$null | Out-Null
$missing = $LASTEXITCODE -ne 0
$ErrorActionPreference = "Stop"
if ($missing) {
  gcloud secrets create GITHUB_DISPATCH_TOKEN --replication-policy automatic --project $project | Out-Null
}
$tmp = New-TemporaryFile
try {
  [IO.File]::WriteAllText($tmp, $pat)
  gcloud secrets versions add GITHUB_DISPATCH_TOKEN "--data-file=$tmp" --project $project | Out-Null
} finally { Remove-Item $tmp }
Set-Clipboard -Value " "
foreach ($secret in "GITHUB_DISPATCH_TOKEN", "TELEGRAM_BOT_TOKEN") {
  gcloud secrets add-iam-policy-binding $secret --member $runtime --role roles/secretmanager.secretAccessor --project $project | Out-Null
}

# New app revision with both tokens. Deploys keep them (they only change the image).
$suffix = "tg" + (Get-Date -Format "MMddHHmm")
gcloud run services update home-app --region $region --project $project --revision-suffix $suffix --quiet `
  --update-secrets "TELEGRAM_BOT_TOKEN=TELEGRAM_BOT_TOKEN:latest,GITHUB_DISPATCH_TOKEN=GITHUB_DISPATCH_TOKEN:latest" | Out-Null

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
Write-Host "Done. Tap a button in Telegram: it should answer within a second. Clipboard cleared." -ForegroundColor Green
