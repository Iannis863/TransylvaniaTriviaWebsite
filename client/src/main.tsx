import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// Keep existing invitations and links in older welcome emails working.
const legacyInvitation = location.pathname === "/" && (location.hash === "#team" || new URLSearchParams(location.search).has("join"));
if (legacyInvitation || location.pathname === "/team" || location.pathname === "/team/") {
  history.replaceState(history.state, "", "/echipa" + location.search);
}
createRoot(document.getElementById("root")!).render(<App />);
