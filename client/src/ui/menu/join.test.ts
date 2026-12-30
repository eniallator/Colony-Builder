import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupJoin } from "./join.ts";

const play = vi.fn();

const input = (id: string) => getElement<HTMLInputElement>(`#${id}`);
const type = (id: string, value: string) => {
  input(id).value = value;
  input(id).dispatchEvent(new Event("change"));
};
const submit = (form: string) => {
  getElement(form).dispatchEvent(new SubmitEvent("submit"));
};

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = `
    <main data-screen="menu">
      <button id="join-btn"></button>
      <form id="join-server"></form>
      <form id="join-room"></form>
    </main>`;
  setupJoin(play);
});

describe("setupJoin", () => {
  it("opens the screen for joining a game", () => {
    getElement("#join-btn").click();

    expect(getElement("main").dataset["screen"]).toBe("join");
  });

  it("starts with the page's host as the server", () => {
    expect(input("join-host").value).toBe(location.hostname);
  });

  it("joins the server at the address given", () => {
    type("join-host", " host.test ");

    submit("#join-server");

    expect(play).toHaveBeenCalledExactlyOnceWith({
      type: "server",
      host: "host.test",
    });
  });

  it("joins the room with the code and password given", () => {
    type("join-code", "abc");
    type("join-password", "p");

    submit("#join-room");

    expect(play).toHaveBeenCalledExactlyOnceWith({
      type: "room",
      code: "ABC",
      password: "p",
    });
  });
});
