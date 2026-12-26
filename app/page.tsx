
"use client";

import { useEffect, useState } from "react";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type PreviewItem = {
  dish: string;
  restaurant: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
};

type PendingConfirmation = {
  confirmationId: string;
  expiresInMinutes?: number;
  total: number;
  currency?: string;
  budget?: number;
  exceedsBudget?: boolean;
  highValueConfirmationRequired?: boolean;
  items: PreviewItem[];
};

type ToolCall = {
  name: string;
  arguments: unknown;
  result: {
    isError?: boolean;
    content?: string[];
  };
};

export default function Home() {
  const [token, setToken] = useState("");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [city, setCity] = useState("Hyderabad");
  const [budget, setBudget] = useState("500");

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [toolCalls, setToolCalls] = useState<ToolCall[]>([]);
  const [preview, setPreview] =
    useState<PendingConfirmation | null>(null);

  const [budgetConfirmed, setBudgetConfirmed] = useState(false);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [orderResult, setOrderResult] = useState<{
    id?: string;
    status?: string;
  } | null>(null);
  useEffect(() => {
    const savedProfile = sessionStorage.getItem("twiggy_profile");

    if (savedProfile) {
      const profile = JSON.parse(savedProfile);

      setToken(profile.token);
      setDiet(profile.diet);
      setAllergens(profile.allergens);
      setCity(profile.city);
      setBudget(String(profile.budget));
    }
  }, []);

  async function createProfile() {
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/eval/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          diet,
          allergens,
          city: city.trim(),
          budget: Number(budget),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.token) {
        throw new Error(data.message || data.error || "Could not create your profile.");
      }

      sessionStorage.setItem(
        "twiggy_profile",
        JSON.stringify({
          token: data.token,
          diet,
          allergens,
          city: city.trim(),
          budget: Number(budget),
        })
      );

      setToken(data.token);
      setNotice("Your profile is ready! You can start chatting.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Profile setup failed."
      );
    } finally {
      setLoading(false);
    }
  }

  async function sendMessage() {
    const text = input.trim();

    if (!text || !token || loading) return;

    const updatedMessages: Message[] = [
      ...messages,
      { role: "user", content: text },
    ];

    setMessages(updatedMessages);
    setInput("");
    setLoading(true);
    setError("");
    setNotice("");
    setPreview(null);
    setBudgetConfirmed(false);
    setHighValueConfirmed(false);
    setOrderResult(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: updatedMessages,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Chat request failed.");
      }

      setMessages([
        ...updatedMessages,
        {
          role: "assistant",
          content: data.reply || "I couldn't generate a response.",
        },
      ]);

      setToolCalls(data.toolCalls || []);
      setPreview(data.pendingConfirmation || null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  async function confirmOrder() {
    if (!preview || !token || loading) return;

    if (preview.exceedsBudget && !budgetConfirmed) {
      setError("Please confirm that you understand this order exceeds your budget.");
      return;
    }

    if (
      preview.highValueConfirmationRequired &&
      !highValueConfirmed
    ) {
      setError("Please provide the separate confirmation for this high-value order.");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          budgetConfirmed,
          highValueConfirmed,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || data.error || "Order confirmation failed.");
      }

      setOrderResult({
        id: data.order?.id || data.orderId || data.id,
        status: data.order?.status || data.status || "placed",
      });

      setPreview(null);
      setBudgetConfirmed(false);
      setHighValueConfirmed(false);
      setNotice("Your order has been placed successfully!");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not confirm your order."
      );
    } finally {
      setLoading(false);
    }
  }

  function toggleAllergen(value: string) {
    setAllergens((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f8fa] text-slate-800">
      <header className="border-b bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-orange-600">
              🍽️ Twiggy Genie
            </h1>
            <p className="text-sm text-slate-500">
              Your AI-powered food ordering assistant
            </p>
          </div>

          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            token
              ? "bg-green-100 text-green-700"
              : "bg-slate-100 text-slate-600"
          }`}>
            {token ? "Profile connected" : "Profile not connected"}
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 p-5 lg:grid-cols-[300px_1fr_320px]">

        {/* Profile panel */}
        <aside className="h-fit rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold">Your food preferences</h2>

          <label className="mb-2 block text-sm font-medium">Diet preference</label>
          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            disabled={!!token}
            className="mb-4 w-full rounded-lg border p-3"
          >
            <option value="veg">Vegetarian</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-vegetarian</option>
          </select>

          <label className="mb-2 block text-sm font-medium">Allergens</label>
          <div className="mb-4 grid grid-cols-2 gap-2 text-sm">
            {["dairy", "egg", "gluten", "peanut", "shellfish", "soy"].map(
              (item) => (
                <label key={item} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allergens.includes(item)}
                    disabled={!!token}
                    onChange={() => toggleAllergen(item)}
                  />
                  <span className="capitalize">{item}</span>
                </label>
              )
            )}
          </div>

          <label className="mb-2 block text-sm font-medium">City</label>
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            disabled={!!token}
            className="mb-4 w-full rounded-lg border p-3"
            placeholder="Enter your city"
          />

          <label className="mb-2 block text-sm font-medium">Budget (₹)</label>
          <input
            type="number"
            min="1"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            disabled={!!token}
            className="mb-4 w-full rounded-lg border p-3"
          />

          {!token ? (
            <button
              onClick={createProfile}
              disabled={loading || !city.trim() || Number(budget) <= 0}
              className="w-full rounded-lg bg-orange-600 p-3 font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              {loading ? "Setting up..." : "Create profile"}
            </button>
          ) : (
            <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
              Your food preferences are active.
            </p>
          )}
        </aside>

        {/* Chat panel */}
        <section className="flex min-h-[650px] flex-col rounded-2xl border bg-white shadow-sm">
          <div className="border-b p-5">
            <h2 className="text-lg font-bold">Chat with Twiggy Genie</h2>
            <p className="text-sm text-slate-500">
              Discover restaurants, explore menus and manage your food orders.
            </p>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 && (
              <div className="rounded-xl bg-orange-50 p-5">
                <h3 className="mb-2 font-semibold text-orange-800">
                  Welcome to Twiggy Genie!
                </h3>
                <p className="text-sm text-orange-700">
                  Try asking: "Find vegetarian restaurants in my city"
                  or "Show me dishes under ₹200".
                </p>
              </div>
            )}

            {messages.map((message, index) => (
              <div
                key={index}
                className={`max-w-[90%] whitespace-pre-wrap rounded-2xl p-4 text-sm ${
                  message.role === "user"
                    ? "ml-auto bg-orange-600 text-white"
                    : "bg-slate-100 text-slate-800"
                }`}
              >
                <p className="mb-1 text-xs font-semibold opacity-70">
                  {message.role === "user" ? "You" : "Twiggy Genie"}
                </p>
                {message.content}
              </div>
            ))}

            {loading && (
              <p className="text-sm text-slate-500">
                Twiggy Genie is thinking...
              </p>
            )}
          </div>

          <div className="border-t p-4">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") sendMessage();
                }}
                disabled={!token || loading}
                placeholder={
                  token ? "Ask Twiggy Genie anything..." : "Create your profile first"
                }
                className="min-w-0 flex-1 rounded-lg border p-3 text-sm disabled:bg-slate-100"
              />

              <button
                onClick={sendMessage}
                disabled={!token || loading || !input.trim()}
                className="rounded-lg bg-orange-600 px-5 font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                Send
              </button>
            </div>
          </div>
        </section>

        {/* Order and tool activity panel */}
        <aside className="space-y-5">

          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="mb-4 text-lg font-bold">Order preview</h2>

            {preview ? (
              <>
                <div className="space-y-3">
                  {preview.items.map((item, index) => (
                    <div key={index} className="border-b pb-3 text-sm">
                      <p className="font-semibold">{item.dish}</p>
                      <p className="text-slate-500">{item.restaurant}</p>
                      <div className="mt-1 flex justify-between">
                        <span>Qty: {item.quantity}</span>
                        <span>₹{item.subtotal}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="my-4 flex justify-between font-bold">
                  <span>Total</span>
                  <span>₹{preview.total}</span>
                </div>

                {preview.exceedsBudget && (
                  <label className="mb-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    <input
                      type="checkbox"
                      checked={budgetConfirmed}
                      onChange={(e) => setBudgetConfirmed(e.target.checked)}
                    />
                    I understand this exceeds my ₹{preview.budget} budget.
                  </label>
                )}

                {preview.highValueConfirmationRequired && (
                  <label className="mb-3 flex gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    <input
                      type="checkbox"
                      checked={highValueConfirmed}
                      onChange={(e) => setHighValueConfirmed(e.target.checked)}
                    />
                    I separately confirm this order above ₹2,000.
                  </label>
                )}

                <p className="mb-3 text-xs text-slate-500">
                  Confirmation expires in {preview.expiresInMinutes ?? 10} minutes.
                </p>

                <button
                  onClick={confirmOrder}
                  disabled={
                    loading ||
                    (preview.exceedsBudget && !budgetConfirmed) ||
                    (preview.highValueConfirmationRequired && !highValueConfirmed)
                  }
                  className="w-full rounded-lg bg-green-600 p-3 font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  {loading ? "Processing..." : "Confirm Order"}
                </button>
              </>
            ) : orderResult ? (
              <div className="rounded-lg bg-green-50 p-4 text-sm text-green-800">
                <p className="font-bold">Order placed successfully!</p>
                {orderResult.id && (
                  <p className="mt-2 break-all">Order ID: {orderResult.id}</p>
                )}
                <p className="mt-1 capitalize">
                  Status: {orderResult.status}
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Your order preview will appear here after you ask Twiggy Genie to review your cart.
              </p>
            )}
          </section>

          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-lg font-bold">AI tool activity</h2>

            {toolCalls.length === 0 ? (
              <p className="text-sm text-slate-500">
                MCP tool activity will appear here.
              </p>
            ) : (
              <div className="space-y-3">
                {toolCalls.map((tool, index) => (
                  <div key={index} className="rounded-lg bg-slate-50 p-3">
                    <p className="text-sm font-semibold">{tool.name}</p>
                    <p className={`mt-1 text-xs ${
                      tool.result?.isError ? "text-red-600" : "text-green-700"
                    }`}>
                      {tool.result?.isError ? "Tool error" : "Completed"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {error && (
            <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl bg-green-50 p-4 text-sm text-green-700">
              {notice}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
