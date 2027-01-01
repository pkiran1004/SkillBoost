import { readFileSync } from "node:fs";
import { join } from "node:path";
export function schemaText() {
  return readFileSync(join(process.cwd(), "schema.sql"), "utf8");
}
export async function migrate(db) {
  const q = async (sql, ...args) => (await db.query(sql, args))[0];
  for (const stmt of schemaText().split(";")) if (stmt.trim()) await q(stmt);
  await db.beginTransaction();
  await q("INSERT IGNORE INTO site_options(id) VALUES(1)");
  await q("INSERT IGNORE INTO platform(id) VALUES(1)");
  await q(
    "INSERT IGNORE INTO flags VALUES ('maintenance',0),('messaging',0),('approval',0)",
  );
  for (const f of [
    "registration",
    "materials",
    "posts",
    "comments",
    "images",
    "practice",
    "sharing",
    "video",
    "imgbb",
    "groq",
    "gemini",
    "openrouter",
  ])
    await q(
      "INSERT IGNORE INTO flags VALUES(?,?)",
      f,
      [
        "registration",
        "materials",
        "posts",
        "comments",
        "images",
        "practice",
        "sharing",
      ].includes(f),
    );
  if (!(await q("SELECT id FROM users WHERE handle='studio'")).length) {
    for (const d of "DevOps and Cloud|Software Testing and QA|IT and Computer Science|Python Development|Web Development|Artificial Intelligence|Data Science|Cybersecurity|Mechanical Engineering|Automotive Engineering|Electrical Engineering|Electronics and Embedded Systems|Civil Engineering|Commerce and Management|Creative Design|General".split(
      "|",
    ))
      await q("INSERT IGNORE INTO domains(name) VALUES(?)", d);
    const owner = (
      await q(
        "INSERT INTO users(handle,name,private,bio) VALUES('studio','SkillBoost Studio',0,'Short lessons for your next project.')",
      )
    ).insertId;
    for (const [domain, tech, title, body, answer] of [
      [
        1,
        "Kubernetes",
        "A rollout stalls. What do you check first?",
        "The new pods are running, but the deployment never completes. Explain how you would narrow down the cause before rolling back.",
        "Check rollout status and deployment events. Inspect readiness probes and logs for the new pods. Compare revisions and roll back if service is affected.",
      ],
      [
        2,
        "API Testing",
        "How would you test a checkout retry?",
        "A mobile client times out just after submitting an order. What would you assert after retrying?",
        "Reuse the idempotency key. Assert a single order and a single payment. Verify the response and database state.",
      ],
      [
        4,
        "Python",
        "Why does the second call retain data?",
        "A function uses an empty list as its default argument and appends one record per call.",
        "The default list is created once. Use None and create a new list inside the function.",
      ],
      [
        10,
        "Infotainment",
        "Test a Bluetooth handover",
        "A driver takes a call while music is playing. What should your test cover?",
        "Check audio focus, microphone input, call controls and media resume. Repeat during a disconnect.",
      ],
      [
        7,
        "SQL",
        "Find repeated customer IDs",
        "Group rows by customer and filter the groups after counting.\n\n~~~sql\nSELECT customer_id, COUNT(*)\nFROM customers\nGROUP BY customer_id\nHAVING COUNT(*) > 1;\n~~~",
        "",
      ],
      [
        2,
        "QA",
        "Turn “fast” into a measurable requirement",
        "Replace vague timing with a percentile, workload and environment.\n\n**Example** — 95% of searches return within two seconds at 50 concurrent users on staging.",
        "",
      ],
      [
        1,
        "Docker",
        "Read the last 50 container logs",
        "Use a bounded log sample before following live output. This keeps a busy service from flooding your terminal.\n\n~~~sh\ndocker logs --tail 50 --follow api\n~~~\n\n**Try it** — Replace `api` with a running container name. Press Ctrl+C to stop following.",
        "",
      ],
    ])
      await q(
        "INSERT INTO cards(owner,domain,tech,title,body,answer,kind,difficulty,status,audience) VALUES(?,?,?,?,?,?,?,'Intermediate','live','public')",
        owner,
        domain,
        tech,
        title,
        body,
        answer,
        answer ? "Interview" : "Lesson",
      );
  }
  for (const [domain, names] of [
    [
      1,
      "Linux,Docker,Kubernetes,AWS,Terraform,Ansible,Git,GitHub Actions,Jenkins,CI/CD,Prometheus,Grafana",
    ],
    [
      2,
      "API Testing,SQL,Postman,Regression,Agile,SDLC,STLC,Selenium,Playwright",
    ],
    [4, "Python,Django,FastAPI"],
    [5, "JavaScript,React,TypeScript,Node.js"],
    [10, "Bluetooth,Android Auto,CarPlay,CAN"],
  ]) {
    for (const name of names.split(","))
      await q(
        "INSERT IGNORE INTO technologies(domain,name) SELECT id,? FROM domains WHERE id=?",
        name,
        domain,
      );
  }
  await db.commit();
}
