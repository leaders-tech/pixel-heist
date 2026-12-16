// Mount Pixel Heist. Edit when startup changes. Keep one entry point.
import ReactDOM from "react-dom/client";
import { Game } from "./game/Game";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "@fontsource/archivo-black/latin-400.css";
import "./index.css";

if ("serviceWorker" in navigator) {
  void import("virtual:pwa-register").then(({ registerSW }) => registerSW({ immediate: true }));
}

const root = ReactDOM.createRoot(document.getElementById("root")!);
if (import.meta.env.DEV && import.meta.env.VITE_TEMPLATE_E2E === "1" && location.pathname !== "/") {
  const { App } = await import("./app/App");
  const { AuthProvider } = await import("./app/auth");
  const { BrowserRouter } = await import("react-router-dom");
  root.render(
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>,
  );
} else {
  root.render(<Game />);
}
