// A tiny fake RiseUp server for Playwright. Test-only.
//   GET  /api/external/transactions?cashflowMonth=YYYY-MM   (needs the e2e token)
//   POST /__reset?year=2019   new transaction ids and dates in that year
//   POST /__expired?on=1|0    make the token look expired (401)
import http from "node:http";

const TOKEN = "e2e-token";
let generation = 0;
let year = 2019;
let expired = false;

function transactions() {
  const base = (n, extra) => ({
    transactionId: `g${generation}-${n}`,
    transactionDate: `${year}-02-10T00:00:00.000Z`,
    isIncome: false,
    isExcluded: false,
    accountNickname: "ויזה",
    ...extra,
  });
  return [
    base("a", { businessName: "סופר שכונתי", amount: 77.77, categoryLabel: "סופר" }),
    base("b", { businessName: "מסעדה <b>x</b>", amount: 88.88, categoryLabel: "מסעדות" }),
    base("c", { businessName: "קפה", amount: 50, categoryLabel: "אחר", isInstallment: true, installmentNumber: 2, totalNumberOfInstallments: 6 }),
    base("income", { businessName: "משכורת", amount: 9000, isIncome: true }),
    base("excluded", { businessName: "העברה", amount: 300, isExcluded: true }),
  ];
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === "/health") return send(200, { ok: true });
  if (url.pathname === "/__reset") {
    generation += 1;
    year = Number(url.searchParams.get("year") ?? 2019);
    return send(200, { generation });
  }
  if (url.pathname === "/__expired") {
    expired = url.searchParams.get("on") === "1";
    return send(200, { expired });
  }
  if (url.pathname === "/api/external/transactions") {
    if (expired || req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { error: "unauthorized" });
    return send(200, { transactions: transactions(), _meta: { source: "fake" } });
  }
  return send(404, {});
});

server.listen(3101);
