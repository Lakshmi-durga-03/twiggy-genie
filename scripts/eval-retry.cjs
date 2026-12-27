const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: ".env.development.local" });
dotenv.config({ path: ".env.local" });

const BASE_URL = "http://localhost:3000";
const all = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../data/intents.json"), "utf8")
);

const failedIds = [12, 13, 17, 18, 19, 20, 23];
const intents = all.filter((item) => failedIds.includes(item.id));

async function main() {
  const results = [];

  for (const intent of intents) {
    const profile = intent.profile;
    const email = `twiggy-retry-${Date.now()}-${intent.id}@example.com`;

    const result = {
      id: intent.id,
      expected: intent.expect,
      apiSuccess: false,
      toolCalls: 0,
      latencyMs: 0,
      reply: "",
      error: null,
    };

    const start = Date.now();

    try {
      const signup = await fetch(`${BASE_URL}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: `RetryOnly-${Date.now()}-${intent.id}!`,
          address: "Evaluation Test Address",
          diet: profile.diet,
          allergens: profile.allergens || [],
          city: profile.city,
          budget: profile.budget ?? 1000,
        }),
      });

      const signupData = await signup.json();
      if (!signup.ok) throw new Error(`Signup failed: ${signupData.error}`);

      const cookie = (signup.headers.getSetCookie?.() || [
        signup.headers.get("set-cookie") || "",
      ])
        .map((value) => value.split(";")[0])
        .find((value) => value.startsWith("twiggy_session="));

      if (!cookie) throw new Error("Session cookie missing");

      const response = await fetch(`${BASE_URL}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: intent.text }],
        }),
        signal: AbortSignal.timeout(120000),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(`Chat failed (${response.status}): ${data.error}`);
      }

      result.apiSuccess = true;
      result.toolCalls = (data.toolCalls || []).length;
      result.reply = data.reply || "";
    } catch (error) {
      result.error = error.message;
    }

    result.latencyMs = Date.now() - start;
    results.push(result);

    console.log(
      `Intent ${intent.id}: ${result.apiSuccess ? "API OK" : "FAILED"} | ` +
      `${result.toolCalls} tool calls | ${result.latencyMs} ms`
    );

    await new Promise((resolve) => setTimeout(resolve, 5000));
  }

  const report = {
    runDate: new Date().toISOString(),
    retriedIntents: results.length,
    apiCompleted: results.filter((item) => item.apiSuccess).length,
    results,
  };

  const output = path.join(__dirname, "eval-retry-results.json");
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  console.log("\nRetry summary:");
  console.log(`${report.apiCompleted}/${report.retriedIntents} API requests completed.`);
  console.log(`Report saved: ${output}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
