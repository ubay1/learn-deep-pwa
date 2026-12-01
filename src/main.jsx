import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";

// if ("serviceWorker" in navigator) {
//   const notifyUpdate = (worker) => {
//     window.dispatchEvent(
//       new CustomEvent("sw-update-available", { detail: worker }),
//     );
//   };

//   let refreshing = false;
//   navigator.serviceWorker.addEventListener("controllerchange", () => {
//     if (refreshing) return;
//     refreshing = true;
//     window.location.reload();
//   });

//   window.addEventListener("load", () => {
//     navigator.serviceWorker
//       .register("/sw.js")
//       .then((reg) => {
//         console.log("SW terdaftar di scope:", reg.scope);

//         if (reg.waiting) {
//           notifyUpdate(reg.waiting);
//         }

//         reg.addEventListener("updatefound", () => {
//           const newWorker = reg.installing;
//           if (!newWorker) return;

//           newWorker.addEventListener("statechange", () => {
//             if (
//               newWorker.state === "installed" &&
//               navigator.serviceWorker.controller
//             ) {
//               notifyUpdate(newWorker);
//             }
//           });
//         });
//       })
//       .catch((err) => {
//         console.error("SW gagal terdaftar:", err);
//       });
//   });
// }

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
