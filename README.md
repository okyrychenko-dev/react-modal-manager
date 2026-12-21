# @okyrychenko-dev/react-modal-manager

[![npm version](https://img.shields.io/npm/v/@okyrychenko-dev/react-modal-manager.svg)](https://www.npmjs.com/package/@okyrychenko-dev/react-modal-manager)
[![npm downloads](https://img.shields.io/npm/dm/@okyrychenko-dev/react-modal-manager.svg)](https://www.npmjs.com/package/@okyrychenko-dev/react-modal-manager)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

Use this package when you need an answer from a dialog. For example, open an
edit dialog, wait for the new value, then save it. TypeScript checks what you
pass in and what you get back.

Each `ModalProvider` manages its own dialogs. The package opens them, returns
their results and removes them. Your dialog components handle the layout,
styling and accessibility.

## Installation

```sh
pnpm add @okyrychenko-dev/react-modal-manager
```

The package has one peer dependency, React 18 or 19. If you use TypeScript,
use version 5.1 or later and React types that match your setup. If you copy the
confirmation button below, install `@okyrychenko-dev/type-utils` too.

```sh
pnpm add @okyrychenko-dev/type-utils
```

## Core API for 1.x

In 1.x, we keep the public exports and types from
`@okyrychenko-dev/react-modal-manager` compatible in both ESM and CommonJS.
A Provider and the hooks or registries it uses must come from the same installed
copy and module format.

Type your dialog props with `ModalComponentProps<TInput, TResult>` and pass the
component to `createModal()`. Then call `open()` on the manager from
`useModalManager()` or on a typed registry. TypeScript checks the input and knows
the result type in both cases. You can leave out the input when its type is
`void` or `undefined`.
[Custom dialog example without a UI library](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/examples/snippets/adoption-paths.typecheck.tsx)

## Start with a complete dialog

To add a confirmation dialog to a React app, start with the
[React and Radix example](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/portable-react.md).
It includes the components, CSS and setup.

For Next.js, use the [Next.js and Radix example](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/examples/nextjs-dialog/README.md).
It shows how to open dialogs one after another, close a dialog when its launcher
unmounts and recover from render errors. Run `pnpm run preview:nextjs` to try it
with this checkout. The preview builds and installs the local package because
the example's pinned version, 0.2.0, lacks some APIs it uses.

In both examples, the renderer sets up the Radix root, portal and overlay.
The confirmation component supplies the dialog content and handles dismissal
and initial focus. Pass the renderer and confirmation definition to
`ModalProvider` and it renders the dialogs for you.

The core package works on its own. Radix, React DOM and Next.js are used by
the examples.

Put this button inside the configured Provider to open a confirmation dialog
and read the result.

```tsx
"use client";

import {
  ModalDismissError,
  useModalManager,
} from "@okyrychenko-dev/react-modal-manager";
import { isInstanceOf } from "@okyrychenko-dev/type-utils";
import { useState } from "react";
import type { ReactNode } from "react";

export function ConfirmationButton(): ReactNode {
  const modal = useModalManager();
  const [outcome, setOutcome] = useState("Ready");

  async function handleClick(): Promise<void> {
    try {
      const result = await modal.confirm({
        title: "Delete report?",
        description: "This demo does not change your data.",
      });
      setOutcome(
        result.confirmed ? "Confirmed" : `Cancelled: ${result.reason}`,
      );
    } catch (error: unknown) {
      if (isInstanceOf(error, ModalDismissError)) {
        setOutcome(`Dismissed: ${error.reason}`);
      } else {
        setOutcome("Failed");
        console.error(error);
      }
    }
  }

  return (
    <>
      <button onClick={() => void handleClick()}>Open confirmation</button>
      <p role="status">{outcome}</p>
    </>
  );
}
```

Check `result.confirmed` before acting on the answer. When it is false,
`result.reason` tells you why. This example only shows the answer on screen.
To delete the report, put the delete call in the confirmed branch inside
the `try` block.
[Confirmation button source](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/examples/snippets/ConfirmationButton.tsx)

### Outcomes

| Action                                                                | Promise outcome                                                                     |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Confirm in either implementation                                      | Resolves `{ confirmed: true }`                                                      |
| Cancel in the Radix example or built-in confirmation                  | Resolves `{ confirmed: false, reason: "cancel" }`                                   |
| Escape or outside interaction in the Radix example (when dismissible) | Resolves `{ confirmed: false, reason: "dismiss" }`                                  |
| Escape or Dismiss button in built-in reference confirmation           | Resolves `{ confirmed: false, reason: "dismiss" }` when dismissible                 |
| `handle.dismiss()` or manager/registry `dismiss(id)`                  | Rejects with `ModalDismissError`, default reason `"dismiss"`                        |
| `closeAll()`                                                          | Rejects pending operations with reason `"close-all"`                                |
| Provider unmount                                                      | Rejects pending operations with reason `"provider-unmount"`                         |
| Custom content `close(result)` / `reject(error)`                      | Resolves the typed result / rejects; non-Error rejections become `ModalRejectError` |

In a custom dialog you can decide what Cancel does. Call `close(result)` to
return a value or dismiss the dialog to reject it. The first call to `close`,
`reject` or `dismiss` sets the outcome. Later calls have no effect.

Set `closeDelayMs` to keep the dialog rendered for a short time after its
result is ready. A positive delay up to 2,147,483,647 ms keeps the instance in
`"closing"` until the timer expires. Zero, negative values, `NaN`, infinities,
and values above that limit remove the instance immediately. Use
`await handle.whenRemoved()` to wait until the Provider removes the instance
from its list, including when the Provider is disposed. The DOM update,
focus change and animation can finish at a different time.
[Typed flows and cleanup](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/typed-flows.md)

### Reference confirmation

`ModalProvider` uses an unstyled confirmation by default. Pass `confirmModal`
to use your own. With `dismissible: false`, Escape does nothing and the Dismiss
button is hidden. Cancel and Confirm still return results. Calling
`handle.dismiss()` still rejects the result.

The built-in confirmation uses the dialog role, sets the initial focus, keeps
Tab inside the dialog and restores focus on close. An overlay, portal and background isolation are
up to your app. With a Radix renderer, use the confirmation content from the
recipe so the dialog has a single Radix surface.

## Custom flows and scope

`open()` returns a `ModalHandle<TResult>` you can await. It also has
`instanceId`, `dismiss()` and `whenRemoved()`.

Use a separate registry for each scope that opens dialogs outside React. If
Providers share a registry, calls go to the one that attached most recently.
If it detaches, calls go to the next most recently attached Provider.
`isReady()` returns false when none are left. Reattaching a Provider puts it
first again. Updating its settings keeps the same order.

Registry calls such as `dismiss(id)` and `closeAll()` follow that order.
Different Providers can use the same instance ID. If you plan to dismiss a
specific dialog later, keep its handle and call `handle.dismiss()`.
[Two-scope example](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/README.md#run-the-scope-example)

If the registry has no Provider, `open`, `confirm`, `dismiss` and
`closeAll` throw right away. `open` also throws if the key is unknown.
A child can open a dialog in its first `useEffect`. If it uses
`useLayoutEffect`, the registry may still be waiting for a Provider.

When React Activity hides a Provider, pending operations reject with
`provider-unmount`. You can open new dialogs when it becomes visible again.

A dialog can stay open after the component that opened it unmounts. If you
want it to close with that component, use `useOwnedModalHandles()`.
`owner.track(handle)` gives you a plain promise with the same result or error.
The hook dismisses any pending handles you tracked when it cleans up.
Before starting async work, save `const isActive = owner.captureLifetime()`.
Call `isActive()` before updating state or opening another dialog.
This hook is available in the current checkout.

`ModalProvider` already renders a viewport. Use its `renderer` prop to wrap
the content or render it in a portal. The renderer gets the instance ID and
status (`"open"` or `"closing"`). Your app handles the look, accessibility,
focus and animation for custom dialogs. If you add a `ModalViewport`, the same
dialogs render again and their effects run in both places.

Dialog content reads React context where the Provider renders it. Put shared
context above the Provider or pass data from the caller as typed input.

Wrap each dialog's content in its own React error boundary. In the fallback,
show a button that calls the dialog's `dismiss()`. The caller receives a
`ModalDismissError` with reason `"dismiss"`, and `whenRemoved()` resolves when
the lifecycle removes the dialog. Other dialogs in the same Provider stay usable.

Your app reports the error. The boundary catches render errors in its children.
Handle errors from event handlers and async work where they occur.

If a dialog fails to render, its result stays pending until an action such as
dismissal settles it. If the error happens during exit, the result keeps its
original value or error, and the removal delay still applies. When the Provider
unmounts, pending operations reject with reason `"provider-unmount"`.

## Upgrading from 0.3.0

Calls that open dialogs, read results or wait for removal work the same way.
You can now import `useOwnedModalHandles()` and `OwnedModalHandles` from the
package root.

If you used a timer to wait for the registry on mount, move the call into a
child's `useEffect`. If you use React Activity, handle the `provider-unmount`
rejection when it hides the Provider. Open a new dialog if you need one after
the Provider is visible again.

## Guides and verification

- [Registries, scope and context](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/registry-and-scope.md)
- [Dialog integration and framework recipes](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/dialog-integration.md)
- [Public API reference](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/api-reference.md)
- [Package checks and development commands](https://github.com/okyrychenko-dev/react-modal-manager/blob/main/guides/package-and-development.md)

After installing dependencies, run these commands from the repository root.

| Command                                | What it does                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run check`                       | Check lint, formatting and types. Run the core tests and check the example snippets.                                      |
| `pnpm run preview:nextjs`              | Build and serve the Next.js example with the packed local library. Press Ctrl+C to stop it and remove the temporary copy. |
| `pnpm run test:nextjs:unit`            | Check types and run tests in a separate copy of the Next.js example with the packed library installed.                    |
| `pnpm run test:nextjs`                 | Run the unit checks, lint the example, build it for production and test it in Chromium.                                   |
| `pnpm run build && pnpm run storybook` | Build the library and open the interactive stories.                                                                       |
| `pnpm run test:storybook`              | Run the Storybook tests in the browser.                                                                                   |

For browser tests, install Chromium with `pnpm exec playwright install chromium`.
You can run the preview without it. The browser tests cover specific scenarios.
A full accessibility review covers more than those tests.

## License

MIT © [Oleksii Kyrychenko](https://github.com/okyrychenko-dev)
