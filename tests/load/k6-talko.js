import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    http_api_load: {
      executor: "ramping-vus",
      startVUs: 2,
      stages: [
        { duration: "10s", target: 10 },
        { duration: "20s", target: 20 },
        { duration: "10s", target: 0 },
      ],
      exec: "httpFlow",
    },
    ws_realtime_load: {
      executor: "constant-vus",
      vus: 10,
      duration: "20s",
      exec: "wsFlow",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:5000";
const WS_URL = __ENV.WS_URL || "ws://127.0.0.1:5000/ws";

export function httpFlow() {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  const csrf = http.get(`${BASE_URL}/api/auth/csrf`);
  check(csrf, { "csrf 200": (r) => r.status === 200 });
  sleep(0.5);
}

export function wsFlow() {
  const csrf = http.get(`${BASE_URL}/api/auth/csrf`);
  const csrfToken = csrf.json("data.csrfToken");
  const username = `k6_user_${__VU}_${__ITER}`;

  const reg = http.post(
    `${BASE_URL}/api/auth/register`,
    JSON.stringify({ username, password: "Password123!" }),
    {
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
    },
  );
  check(reg, { "register 201": (r) => r.status === 201 });

  const jar = http.cookieJar();
  const cookies = jar.cookiesForURL(BASE_URL);
  const cookieHeader = Object.entries(cookies)
    .map(([k, vals]) => `${k}=${vals[0]}`)
    .join("; ");

  const res = ws.connect(WS_URL, { headers: { Cookie: cookieHeader } }, (socket) => {
    socket.on("open", () => {
      socket.send(JSON.stringify({ type: "ping" }));
    });
    socket.setTimeout(() => socket.close(), 1500);
  });
  check(res, { "ws status 101": (r) => r && r.status === 101 });
}
