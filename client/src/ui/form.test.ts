import { getElement, toElement } from "niall-utils/ui";
import { createParsers, textParser } from "seriform";
import { describe, expect, it, vi } from "vitest";

import { setupForm } from "./form.ts";

const build = () => {
  const container = toElement("<form></form>");
  const submit = vi.fn();
  const empty = setupForm(
    container,
    createParsers({ name: textParser({}) }),
    submit
  );
  const input = () => getElement<HTMLInputElement>("#name", container);
  const type = (value: string) => {
    input().value = value;
    input().dispatchEvent(new Event("change"));
  };
  const send = () => {
    const sent = new SubmitEvent("submit", { cancelable: true });
    container.dispatchEvent(sent);
    return sent;
  };
  return { empty, submit, input, type, send };
};

describe("setupForm", () => {
  it("hands over what it holds when sent, without leaving the page", () => {
    const { submit, type, send } = build();
    type("a");

    const sent = send();

    expect(submit).toHaveBeenCalledExactlyOnceWith({ name: "a" });
    expect(sent.defaultPrevented).toBe(true);
  });

  it("can be emptied", () => {
    const { empty, submit, input, type, send } = build();
    type("a");

    empty();
    send();

    expect(input().value).toBe("");
    expect(submit).toHaveBeenCalledExactlyOnceWith({ name: "" });
  });
});
