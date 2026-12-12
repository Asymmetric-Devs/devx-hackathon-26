import { createRoot } from "react-dom/client";
import "@fontsource/inter-tight/400.css";
import "@fontsource/inter-tight/500.css";
import "@fontsource/inter-tight/600.css";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { App } from "./App";
import { I18nProvider } from "./i18n";
import "./tokens.css";
import "./styles.css";
import "./responsive.css";

createRoot(document.getElementById("root")!).render(<I18nProvider><App /></I18nProvider>);
