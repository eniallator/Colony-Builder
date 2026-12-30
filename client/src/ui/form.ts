import { addListener } from "niall-utils/ui";
import {
  SeriForm,
  type AnyParserRecord,
  type InitParserObject,
} from "seriform";

/**
 * Builds a form in `container`, handing what it holds to `submit` when sent.
 * Gives the way to empty it.
 */
export const setupForm = <const R extends AnyParserRecord>(
  container: HTMLElement,
  parsers: InitParserObject<R>,
  submit: (values: R) => void
): (() => void) => {
  const build = () => {
    container.replaceChildren();
    return new SeriForm(parsers, container, { query: "" });
  };
  let form = build();

  addListener(container, "submit", evt => {
    evt.preventDefault();
    submit(form.getAllValues());
  });
  return () => {
    form = build();
  };
};
