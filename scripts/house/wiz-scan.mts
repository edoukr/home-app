/**
 * Reads the live Wi-Fi signal of every WiZ bulb on the LAN.
 *   node scripts/house/wiz-scan.mts [rounds=5] [broadcast=255.255.255.255]
 * Sends {"method":"getPilot"} to UDP 38899 and prints one JSON line per bulb:
 * {"id":"<last 6 of mac>","ip":"...","n":5,"mean":-57,"median":-57,"min":-58,"max":-56}
 * Read-only: getPilot does not change the light.
 */
import { createSocket } from "node:dgram";
import { parsePilot, summarizePilots, type PilotReading } from "../../src/lib/house/survey.ts";

const rounds = Number(process.argv[2] ?? 5);
const broadcast = process.argv[3] ?? "255.255.255.255";
const msg = Buffer.from('{"method":"getPilot","params":{}}');
const readings: PilotReading[] = [];
const ips = new Map<string, string>();

const sock = createSocket("udp4");
sock.on("message", (data, from) => {
  const r = parsePilot(data.toString());
  if (!r) return;
  readings.push(r);
  ips.set(r.id, from.address);
});
sock.bind(() => {
  sock.setBroadcast(true);
  let round = 0;
  const tick = () => {
    if (round++ >= rounds) {
      sock.close();
      const out = [...summarizePilots(readings)].sort((a, b) => b[1].mean - a[1].mean);
      for (const [id, s] of out) console.log(JSON.stringify({ id, ip: ips.get(id), ...s }));
      return;
    }
    sock.send(msg, 38899, broadcast);
    setTimeout(tick, 2000);
  };
  tick();
});
