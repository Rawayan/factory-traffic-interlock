
import { useEffect, useState } from "react";

interface HealthResponse {
  success: boolean;
  message: string;
  timestamp: string;
}

function App() {
  const [status, setStatus] = useState<
    "loading" | "online" | "offline"
  >("loading");

  const [message, setMessage] = useState("");

  useEffect(() => {
    const checkBackend = async () => {
      try {
        const apiUrl =
          import.meta.env.VITE_API_URL ||
          "http://localhost:5000";

        const response = await fetch(`${apiUrl}/health`);

        if (!response.ok) {
          throw new Error("Backend request failed");
        }

        const data: HealthResponse = await response.json();

        setStatus("online");
        setMessage(data.message);
      } catch {
        setStatus("offline");
        setMessage("Unable to connect to backend");
      }
    };

    void checkBackend();
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
      <section className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <div className="mb-6">
          <p className="text-sm font-semibold tracking-widest text-emerald-400">
            INDUSTRIAL IoT SYSTEM
          </p>

          <h1 className="mt-3 text-3xl font-bold">
            Factory Traffic & Bay Interlock
          </h1>

          <p className="mt-3 text-slate-400">
            Operator Console initialization
          </p>
        </div>

        <div className="rounded-xl bg-slate-800 p-5">
          <p className="text-sm text-slate-400">
            Backend Connection
          </p>

          <p
            className={`mt-2 font-semibold ${
              status === "online"
                ? "text-emerald-400"
                : status === "offline"
                  ? "text-red-400"
                  : "text-yellow-400"
            }`}
          >
            {status.toUpperCase()}
          </p>

          <p className="mt-2 text-sm text-slate-300">
            {message || "Checking backend connection..."}
          </p>
        </div>

        <p className="mt-6 text-xs text-slate-500">
          Foundation setup — dashboard features will be
          implemented in upcoming steps.
        </p>
      </section>
    </main>
  );
}

export default App;
