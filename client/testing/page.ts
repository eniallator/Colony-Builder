/// <reference types="vite/client" />
import html from "../public/index.html?raw";

const page = new DOMParser().parseFromString(html, "text/html");

// Puts the page in place as it is first loaded, with none of its scripts run.
export const loadPage = (): void => {
  document.body.innerHTML = page.body.innerHTML;
};
