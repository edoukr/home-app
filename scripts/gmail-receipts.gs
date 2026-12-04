/**
 * Sends order emails from stores to home-app. Install once in each Gmail account (see docs/gmail.md).
 * Script properties: APP_URL (https://...run.app, no slash at the end), INGEST_KEY, ACCOUNT (a name for this mailbox).
 */
var LABEL = "home-app";
var MAX_BODY = 50000;
var MAX_PER_RUN = 20;

function props_() {
  var p = PropertiesService.getScriptProperties();
  return { url: p.getProperty("APP_URL"), key: p.getProperty("INGEST_KEY"), account: p.getProperty("ACCOUNT") || "" };
}

function call_(path, options) {
  var c = props_();
  options.headers = { "X-Ingest-Key": c.key };
  options.muteHttpExceptions = true;
  return UrlFetchApp.fetch(c.url + path, options);
}

function senders_() {
  var res = call_("/api/mail/senders", { method: "get" });
  if (res.getResponseCode() !== 200) throw new Error("senders: " + res.getResponseCode());
  return JSON.parse(res.getContentText()).senders;
}

/** Run every 15 minutes (trigger). */
function sendReceipts() {
  var senders = senders_();
  if (senders.length === 0) return;
  var from = senders.map(function (s) { return s.charAt(0) === "@" ? s.slice(1) : s; }).join(" OR ");
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  var threads = GmailApp.search("from:(" + from + ") newer_than:3d -label:" + LABEL, 0, MAX_PER_RUN);
  var account = props_().account;
  threads.forEach(function (thread) {
    var allSent = true;
    thread.getMessages().forEach(function (m) {
      var payload = {
        gmailId: m.getId(),
        messageId: m.getHeader("Message-ID"),
        account: account,
        from: m.getFrom(),
        subject: m.getSubject(),
        date: m.getDate().toISOString(),
        body: m.getPlainBody().slice(0, MAX_BODY),
      };
      var res = call_("/api/mail/ingest", {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify(payload),
      });
      if (res.getResponseCode() !== 200) allSent = false;
    });
    // Label only when every message was accepted, so a failed one is tried again.
    if (allSent) thread.addLabel(label);
  });
}
