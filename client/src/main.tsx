import { createRoot } from "react-dom/client";
import "./i18n"; // the app's language: set up before anything is drawn
import App from "./App";
// Brand fonts, served from this app (the security rules allow no outside fonts).
import "@fontsource/open-sans/latin-400.css";
import "@fontsource/open-sans/latin-600.css";
import "@fontsource/open-sans/latin-700.css";
import "@fontsource/ubuntu/latin-500.css";
import "@fontsource/ubuntu/latin-700.css";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);
