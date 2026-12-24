import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

async function main() {
  const token = process.env.TWIGGY_TEST_TOKEN;

  if (!token) {
    throw new Error("TWIGGY_TEST_TOKEN is not set");
  }

  const client = new Client({
    name: "twiggy-mcp-test",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL("https://twiggy-genie-pi-six.vercel.app/mcp"),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    }
  );

  try {
    await client.connect(transport);

    const result = await client.listTools();

    console.log("MCP connection successful!");
    console.log("Available tools:");

    for (const tool of result.tools) {
      console.log(`- ${tool.name}`);
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error("MCP test failed:", error.message);
  process.exitCode = 1;
});