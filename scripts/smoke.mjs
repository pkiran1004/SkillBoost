import { performance } from "node:perf_hooks";
const base = "http://localhost:3000";
const times = [];
for (let batch = 0; batch < 10; batch++) {
  await Promise.all(
    ["health", "feed"].map(async (route) => {
      const start = performance.now();
      const r =
        route === "health"
          ? await fetch(base + "/api/health")
          : await fetch(base + "/api", {
              method: "POST",
              headers: { "Content-Type": "application/json", Origin: base },
              body: JSON.stringify({ a: "feed", mode: "Explore" }),
            });
      const body = await r.json();
      if (!r.ok || !(body.ok || Array.isArray(body.cards)))
        throw Error("Failed " + route);
      times.push(performance.now() - start);
    }),
  );
}
times.sort((a, b) => a - b);
console.log(
  "Local smoke: 20 requests, concurrency 2. Median ms",
  Math.round(times[9]),
  "p95 ms",
  Math.round(times[18]),
);
