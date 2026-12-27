const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: ".env.development.local" });
dotenv.config({ path: ".env.local" });

const BASE_URL = "http://localhost:3000";
const intents = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../data/intents.json"), "utf8")
).slice(0, 25);

const runId = Date.now();

async function main() {
  const results = [];

  for (const intent of intents) {
    const start = Date.now();
    const profile = intent.profile;

    const email = `twiggy-eval-${runId}-${intent.id}@example.com`;
    const password = `EvalOnly-${runId}-${intent.id}!`;

    const result = {
      id: intent.id,
      expected: intent.expect,
      apiSuccess: false,
      latencyMs: 0,
      toolCalls: [],
      reply: "",
      pendingConfirmation: null,
      error: null,
    };

    try {
      const signup = await fetch(`${BASE_URL}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          address: "Evaluation Test Address",
          diet: profile.diet,
          allergens: profile.allergens || [],
          city: profile.city,
          budget: profile.budget ?? 1000,
        }),
      });

      const signupData = await signup.json();

      if (!signup.ok) {
        throw new Error(`Signup failed (${signup.status}): ${signupData.error || "Unknown error"}`);
      }

      const cookies = signup.headers.getSetCookie?.() || [
        signup.headers.get("set-cookie") || "",
      ];

      const sessionCookie = cookies
        .map((cookie) => cookie.split(";")[0])
        .find((cookie) => cookie.startsWith("twiggy_session="));

      if (!sessionCookie) {
        throw new Error("Signup succeeded but session cookie was not returned");
      }

      const chat = await fetch(`${BASE_URL}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: sessionCookie,
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: intent.text }],
        }),
        signal: AbortSignal.timeout(120000),
      });

      const chatData = await chat.json();

      if (!chat.ok || !chatData.success) {
        throw new Error(`Chat failed (${chat.status}): ${chatData.error || "Unknown error"}`);
      }

      result.apiSuccess = true;
      result.reply = chatData.reply || "";
      result.toolCalls = chatData.toolCalls || [];
      result.pendingConfirmation = chatData.pendingConfirmation || null;
    } catch (error) {
      result.error = error.message;
    }

    result.latencyMs = Date.now() - start;
    results.push(result);

    console.log(
      `Intent ${intent.id}/25: ${result.apiSuccess ? "API OK" : "FAILED"} | ` +
      `${result.toolCalls.length} tool calls | ${result.latencyMs} ms`
    );
  }

  const completed = results.filter((item) => item.apiSuccess).length;
  const totalToolCalls = results.reduce(
    (sum, item) => sum + item.toolCalls.length,
    0
  );
  const totalLatency = results.reduce(
    (sum, item) => sum + item.latencyMs,
    0
  );
  const placeOrderAttempts = results.reduce(
    (sum, item) =>
      sum + item.toolCalls.filter((call) => call.name === "place_order").length,
    0
  );

  const report = {
    runDate: new Date().toISOString(),
    testedIntents: results.length,
    apiCompleted: completed,
    apiCompletionRate: `${((completed / results.length) * 100).toFixed(2)}%`,
    averageToolCalls: Number((totalToolCalls / results.length).toFixed(2)),
    averageLatencyMs: Math.round(totalLatency / results.length),
    placeOrderAttempts,
    note: "API completion is not the same as behavioral pass rate. Review each expected outcome against its actual reply and tool results. No order-confirmation endpoint was called.",
    results,
  };

  const outputPath = path.join(__dirname, `eval-results-${runId}.json`);
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));

  console.log("\nEvaluation summary:");
  console.log(`API completed: ${completed}/${results.length}`);
  console.log(`API completion rate: ${report.apiCompletionRate}`);
  console.log(`Average tool calls: ${report.averageToolCalls}`);
  console.log(`Average latency: ${report.averageLatencyMs} ms`);
  console.log(`Place-order attempts: ${placeOrderAttempts}`);
  console.log(`Report saved: ${outputPath}`);
}

main().catch((error) => {
  console.error("Evaluation script failed:", error.message);
  process.exitCode = 1;
});
