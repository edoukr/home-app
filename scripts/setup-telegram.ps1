# One-time Telegram setup. Copy the bot token from BotFather, send your bot any
# message, then run:  powershell -ExecutionPolicy Bypass -File scripts\setup-telegram.ps1
# Reads the token from the clipboard; never prints it.
#   or, to reuse a bot from another project's .env:  ... -EnvFile path\to\.env
param([string]$EnvFile)
$ErrorActionPreference = "Stop"
$repo = "edoukr/home-app"
$project = "home-management-516617"

if ($EnvFile) {
  $line = Select-String -Path $EnvFile -Pattern '^TELEGRAM_BOT_TOKEN=' | Select-Object -First 1
  $token = ($line.Line -replace '^TELEGRAM_BOT_TOKEN=', '') -replace '[\s"'']', ''
} else {
  $token = ((Get-Clipboard -Raw) -replace '\s', '')
}
if ($token -notmatch '^\d{6,}:[A-Za-z0-9_-]{30,}$') {
  Write-Host "The clipboard doesn't look like a BotFather token. Copy it and try again." -ForegroundColor Red
  exit 1
}

try {
  $updates = Invoke-RestMethod "https://api.telegram.org/bot$token/getUpdates"
} catch {
  # A bot that used a webhook can't be polled; drop the (dead) webhook and retry.
  Invoke-RestMethod "https://api.telegram.org/bot$token/deleteWebhook" | Out-Null
  $updates = Invoke-RestMethod "https://api.telegram.org/bot$token/getUpdates"
}
$chat = $updates.result | ForEach-Object { $_.message.chat } | Where-Object { $_.type -eq "private" } | Select-Object -Last 1
if (-not $chat) {
  Write-Host "No message found. Send your bot any message in Telegram, then run this again." -ForegroundColor Red
  exit 1
}
$chatId = [string]$chat.id

# GitHub: token as a secret, chat id as a variable.
$token | gh secret set TELEGRAM_BOT_TOKEN --repo $repo
gh variable set TELEGRAM_CHAT_ID --repo $repo --body $chatId

# GCP: token for the billing kill switch (budget alerts).
$tmp = New-TemporaryFile
try {
  [IO.File]::WriteAllText($tmp, $token)
  gcloud secrets versions add TELEGRAM_BOT_TOKEN "--data-file=$tmp" --project $project | Out-Null
} finally { Remove-Item $tmp }

# GCP: chat id for the kill switch, in Secret Manager so Terraform needs no tfvars.
gcloud secrets describe TELEGRAM_CHAT_ID --project $project 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  gcloud secrets create TELEGRAM_CHAT_ID --replication-policy=automatic --project $project | Out-Null
}
$tmp = New-TemporaryFile
try {
  [IO.File]::WriteAllText($tmp, $chatId)
  gcloud secrets versions add TELEGRAM_CHAT_ID "--data-file=$tmp" --project $project | Out-Null
} finally { Remove-Item $tmp }

$body = @{ chat_id = $chatId; text = "✅ הבוט מחובר. מעכשיו תקבל כאן רק עדכונים חשובים." } | ConvertTo-Json
Invoke-RestMethod -Method Post -ContentType "application/json; charset=utf-8" `
  -Uri "https://api.telegram.org/bot$token/sendMessage" -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null

Set-Clipboard -Value " "
Write-Host "Done. Check Telegram for a test message. Clipboard cleared." -ForegroundColor Green
