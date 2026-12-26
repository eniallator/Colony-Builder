import { unsafeEntityId, World } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { State } from "../../state.ts";
import { createStateful } from "../types.ts";
import {
  openDialog,
  resetDialog,
  setupDialog,
  updateTabs,
  type Dialog,
  type DialogConfig,
  type DialogTab,
} from "./dialog.ts";
import { dialogs } from "./dialogs.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

// What the real dialogs hold is not under test here, only how they are shown.
const fake = vi.hoisted(() => {
  const tab = (id: string) => ({
    id,
    label: id,
    html: `<input class="search" /><p>${id}</p>`,
    render: vi.fn(),
    setup: vi.fn(),
  });
  const shared = tab("shared");
  // One which is only visible at times.
  const sometimes = { ...tab("sometimes"), visible: vi.fn(() => true) };
  return {
    sometimes,
    // The first dialog's tabs, then the second's, which also has `shared`.
    first: {
      tabs: [shared, tab("only-first")],
      setup: vi.fn((_state: State, _open: (dialog: Dialog) => void) => {
        return undefined;
      }),
    },
    second: {
      tabs: [tab("only-second"), shared, sometimes, tab("also-second")],
    },
    third: { tabs: [shared] },
  };
});
vi.mock("./dialogs.ts", () => ({
  dialogs: {
    inventory: fake.first,
    robot: fake.second,
    process: fake.third,
  },
}));

describe("resetDialog", () => {
  it("closes the dialog and drops the rows of its lists", () => {
    element.append(toElement("<ul><li></li><li></li></ul>"));
    element.showModal();

    resetDialog();

    expect(element.open).toBe(false);
    expect(element.querySelectorAll("li")).toHaveLength(0);
  });
});

const entityId = unsafeEntityId(1);
const configs = Object.entries<DialogConfig>(dialogs);
const tabIds = ({ tabs }: DialogConfig) => tabs.map(({ id }) => id);
// The dialog which has the most tabs, to switch between.
const [shownType, shownConfig] = configs.reduce((most, entry) =>
  tabIds(entry[1]).length > tabIds(most[1]).length ? entry : most
);
const shown: Dialog = { type: shownType as Dialog["type"], entityId };

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren(
    toElement('<button id="inventory-btn"></button>')
  );
  element = addTestDialog();
  vi.clearAllMocks();
});

// The tabs of the elements matching `selector` which `include` accepts.
const tabsWhere = (selector: string, include: (part: HTMLElement) => boolean) =>
  [...element.querySelectorAll<HTMLElement>(selector)]
    .filter(include)
    .map(part => part.dataset["tab"]);
const offered = () => tabsWhere('[role="tab"]', button => !button.hidden);
const selected = () =>
  tabsWhere(
    '[role="tab"]',
    button => button.getAttribute("aria-selected") === "true"
  );
const visible = () => tabsWhere("section", section => !section.hidden);
const tabButton = (tab: string) =>
  getElement(`[role="tab"][data-tab="${tab}"]`, element);
const everyTab = (): DialogTab[] => [
  ...new Map(
    configs.flatMap(([, { tabs }]) => tabs).map(tab => [tab.id, tab])
  ).values(),
];

describe("buildDialog", () => {
  it("makes a button and a section for each tab, once, however many dialogs have it", () => {
    const ids = everyTab().map(({ id }) => id);

    expect(tabsWhere('[role="tab"]', () => true)).toEqual(ids);
    expect(tabsWhere("section", () => true)).toEqual(ids);
  });

  it("puts the sections before the actions", () => {
    const actions = getElement(".dialog-actions", element);

    expect(actions.previousElementSibling?.tagName).toBe("SECTION");
    expect(element.querySelector("section:last-of-type")).toBe(
      actions.previousElementSibling
    );
  });

  it("fills each section with the tab's markup", () => {
    for (const { id, html } of everyTab()) {
      const section = getElement(`section[data-tab="${id}"]`, element);

      expect(section.innerHTML).toBe(toElement(`<div>${html}</div>`).innerHTML);
    }
  });

  it("labels each button with the tab's label", () => {
    for (const { id, label } of everyTab()) {
      expect(tabButton(id).textContent).toBe(label);
    }
  });
});

describe("openDialog", () => {
  it("remembers what it shows, and opens the dialog", () => {
    const dialog = createStateful<Dialog | null>(null);

    openDialog(dialog, shown);

    expect(dialog.value).toBe(shown);
    expect(element.open).toBe(true);
  });

  it.each(configs)(
    "offers the %s dialog's tabs, on the first of them",
    (type, config) => {
      openDialog(createStateful<Dialog | null>(null), {
        entityId,
        type: type as Dialog["type"],
      });

      expect(offered()).toEqual(tabIds(config));
      expect(selected()).toEqual([tabIds(config)[0]]);
      expect(visible()).toEqual([tabIds(config)[0]]);
    }
  );

  it("puts the buttons in the order the dialog gives its tabs", () => {
    openDialog(createStateful<Dialog | null>(null), shown);

    expect(tabsWhere('[role="tab"]', button => !button.hidden)).toEqual(
      tabIds(shownConfig)
    );
  });

  it("goes back to the first tab when opened again", () => {
    const state = createSystemArgs();
    setupDialog(state);
    openDialog(state.dialog, shown);
    const [first, second = ""] = tabIds(shownConfig);
    tabButton(second).click();

    openDialog(state.dialog, shown);

    expect(visible()).toEqual([first]);
  });

  it("clears every search", () => {
    const searches = [...element.querySelectorAll<HTMLInputElement>(".search")];
    for (const search of searches) search.value = "stale";

    openDialog(createStateful<Dialog | null>(null), shown);

    expect(searches.length).toBeGreaterThan(0);
    expect(searches.map(({ value }) => value)).toEqual(searches.map(() => ""));
  });
});

describe("updateTabs", () => {
  const { sometimes } = fake;
  // The dialog which has the tab which is sometimes visible.
  const withIt: Dialog = { type: "robot", entityId };
  const playerId = unsafeEntityId(2);
  const world = new World();
  const ids = fake.second.tabs.map(({ id }) => id);

  // Opens the dialog, with its tabs ready to be switched between.
  const open = () => {
    const state = createSystemArgs();
    setupDialog(state);
    openDialog(state.dialog, withIt);
  };

  it("asks each tab whether it is visible, of the entity and the player", () => {
    open();

    updateTabs(withIt, world, playerId);

    expect(sometimes.visible).toHaveBeenCalledExactlyOnceWith(
      world,
      entityId,
      playerId
    );
  });

  it("shows only the tabs which are visible, the rest being always so", () => {
    open();

    sometimes.visible.mockReturnValue(false);
    updateTabs(withIt, world, playerId);
    expect(offered()).toEqual(ids.filter(id => id !== sometimes.id));

    sometimes.visible.mockReturnValue(true);
    updateTabs(withIt, world, playerId);
    expect(offered()).toEqual(ids);
  });

  it("stays on the tab showing while it is visible", () => {
    open();
    tabButton(sometimes.id).click();

    updateTabs(withIt, world, playerId);

    expect(selected()).toEqual([sometimes.id]);
  });

  it("moves to the first tab once the one showing is not visible", () => {
    open();
    tabButton(sometimes.id).click();
    sometimes.visible.mockReturnValue(false);

    updateTabs(withIt, world, playerId);

    expect(selected()).toEqual([ids[0]]);
    expect(visible()).toEqual([ids[0]]);
  });
});

describe("setupDialog", () => {
  const setup = () => {
    const state = createSystemArgs({
      dialog: createStateful<Dialog | null>(shown),
    });
    setupDialog(state);
    return state;
  };

  it("forgets what it showed once closed", () => {
    const { dialog } = setup();

    element.dispatchEvent(new Event("close"));

    expect(dialog.value).toBeNull();
  });

  it("closes when the backdrop is clicked", () => {
    setup();
    element.open = true;

    element.click();

    expect(element.open).toBe(false);
  });

  it("stays open when the content is clicked", () => {
    setup();
    element.open = true;

    getElement("section", element).click();

    expect(element.open).toBe(true);
  });

  it("switches to the tab whose button is clicked", () => {
    const { dialog } = setup();
    openDialog(dialog, shown);
    const [, second = ""] = tabIds(shownConfig);

    tabButton(second).click();

    expect(selected()).toEqual([second]);
    expect(visible()).toEqual([second]);
    expect(element.open).toBe(true);
  });

  it("sets up each tab once, however many dialogs have it", () => {
    const state = setup();

    for (const { setup: setupTab } of everyTab()) {
      expect(setupTab).toHaveBeenCalledExactlyOnceWith(state);
    }
  });

  it("sets up each dialog which needs it, giving it a way to open one", () => {
    const state = setup();

    expect(fake.first.setup).toHaveBeenCalledExactlyOnceWith(
      state,
      expect.any(Function)
    );
  });

  it("opens the dialog it is given to open", () => {
    const state = setup();
    const open = fake.first.setup.mock.calls[0]?.[1];
    state.dialog.setValue(null);

    open?.(shown);

    expect(state.dialog.value).toBe(shown);
    expect(element.open).toBe(true);
  });
});
