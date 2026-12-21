import { assertDefined } from "@okyrychenko-dev/type-utils";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ModalHandle, useModalManager } from "../../hooks";
import { createModalRegistry } from "../../registry";
import { assertTypeUtilsAssertion } from "../../test/assertTypeUtilsAssertion";
import { ModalProvider } from "../ModalProvider";
import {
  CloseAllExample,
  ConfirmExample,
  DismissExample,
  ExternalDismissExample,
  NonDismissibleConfirmExample,
  NonStringTitleConfirmExample,
  OpenRenameModalExample,
  ProviderUnmountExample,
  RejectExample,
  SharedRegistryProviders,
  TestRenderer,
  customConfirmModal,
  renameReportModal,
} from "./ModalProvider.fixtures";
import type { Optional } from "@okyrychenko-dev/type-utils";
import type { RenameReportResult } from "./ModalProvider.fixtures";

describe("ModalProvider", () => {
  it.each(["manager", "registry"])(
    "should expose removal completion on %s open and confirm handles",
    async (source) => {
      vi.useFakeTimers();

      const registry = createModalRegistry({ rename: renameReportModal });
      const { result, unmount } = renderHook(() => useModalManager(), {
        wrapper: ({ children }) => (
          <ModalProvider registry={registry} closeDelayMs={100}>
            {children}
          </ModalProvider>
        ),
      });
      const handles: Array<ModalHandle<unknown>> = [];

      act(() => {
        if (source === "manager") {
          handles.push(
            result.current.open(renameReportModal, {
              currentName: "Draft",
              reportId: "report-1",
            }),
            result.current.confirm({ title: "Continue?" }),
          );
        } else {
          handles.push(
            registry.open("rename", {
              currentName: "Draft",
              reportId: "report-1",
            }),
            registry.confirm({ title: "Continue?" }),
          );
        }
      });

      const removed = vi.fn();
      const removals = handles.map((handle) => handle.whenRemoved());

      for (const removal of removals) {
        void removal.then(removed);
      }

      const outcomes = handles.map((handle) =>
        handle.catch((error: unknown) => error),
      );

      act(() => {
        for (const handle of handles) {
          handle.dismiss();
        }
      });

      for (const outcome of outcomes) {
        await expect(outcome).resolves.toMatchObject({ reason: "dismiss" });
      }
      expect(removed).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });

      await Promise.all(removals);

      expect(removed).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      act(() => {
        handles.push(registry.confirm({ title: "Pending at unmount" }));
      });

      const pending = handles[2];
      const pendingOutcome = pending.catch((error: unknown) => error);
      const pendingRemoval = pending.whenRemoved();

      unmount();

      await expect(pendingOutcome).resolves.toMatchObject({
        reason: "provider-unmount",
      });
      await expect(pendingRemoval).resolves.toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  afterEach(() => {
    delete document.body.dataset.closeAllCount;
    delete document.body.dataset.confirmed;
    delete document.body.dataset.dismissReason;
    delete document.body.dataset.externalDismissReason;
    delete document.body.dataset.externalInstanceId;
    delete document.body.dataset.providerOneResult;
    delete document.body.dataset.providerTwoResult;
    delete document.body.dataset.rejectMessage;
    delete document.body.dataset.rejectValue;
    delete document.body.dataset.result;
    delete document.body.dataset.unmountDismissReason;

    vi.useRealTimers();
  });

  it("should preserve stack focus through delayed dismissal and provider teardown", async () => {
    vi.useFakeTimers();
    const registry = createModalRegistry({});
    const opener = document.createElement("button");

    document.body.append(opener);
    opener.focus();

    const { unmount } = render(
      <ModalProvider registry={registry} closeDelayMs={100}>
        <span>Scope</span>
      </ModalProvider>,
    );

    let lower: Optional<ModalHandle<unknown>>;
    let upper: Optional<ModalHandle<unknown>>;
    const lowerRejected = vi.fn();
    const upperRejected = vi.fn();

    act(() => {
      lower = registry.confirm({ title: "Lower" });
      void lower.catch(lowerRejected);
    });

    act(() => {
      upper = registry.confirm({ title: "Upper", confirmText: "Upper action" });
      void upper.catch(upperRejected);
    });

    const upperAction = screen.getByRole("button", { name: "Upper action" });

    act(() => lower?.dismiss());

    await act(async () => {
      await Promise.resolve();
    });

    expect(lowerRejected).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "Lower" })).toBeInTheDocument();
    expect(upperAction).toHaveFocus();

    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(
      screen.queryByRole("dialog", { name: "Lower" }),
    ).not.toBeInTheDocument();
    expect(upperAction).toHaveFocus();

    unmount();

    await act(async () => {
      await Promise.resolve();
    });

    expect(upperRejected).toHaveBeenCalledTimes(1);
    expect(opener).toHaveFocus();

    act(() => {
      vi.runAllTimers();
    });
    expect(lowerRejected).toHaveBeenCalledTimes(1);
    expect(upperRejected).toHaveBeenCalledTimes(1);
    opener.remove();
  });

  it("should restore the outside opener when an entire confirmation stack unmounts", async () => {
    const registry = createModalRegistry({});
    const opener = document.createElement("button");

    document.body.append(opener);
    opener.focus();

    const { unmount } = render(
      <ModalProvider registry={registry}>
        <span>Scope</span>
      </ModalProvider>,
    );
    const rejected = vi.fn();

    act(() => {
      void registry.confirm({ title: "Lower" }).catch(rejected);
    });

    act(() => {
      void registry.confirm({ title: "Upper" }).catch(rejected);
    });

    unmount();

    await act(async () => {
      await Promise.resolve();
    });

    expect(rejected).toHaveBeenCalledTimes(2);
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("should open a typed modal and resolve its result", async () => {
    render(
      <ModalProvider>
        <OpenRenameModalExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open rename" }));

    expect(
      screen.getByRole("dialog", { name: "Rename report" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await waitFor(() => {
      expect(document.body.dataset.result).toBe("Revenue updated");
    });

    expect(
      screen.queryByRole("dialog", { name: "Rename report" }),
    ).not.toBeInTheDocument();
  });

  it("should resolve confirm modal results", async () => {
    render(
      <ModalProvider>
        <ConfirmExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(
      screen.getByRole("dialog", { name: "Delete report?" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(document.body.dataset.confirmed).toBe("true");
    });
  });

  it("should hide the built-in confirm dismiss button when dismissible is false", () => {
    render(
      <ModalProvider>
        <NonDismissibleConfirmExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ask locked" }));

    expect(
      screen.getByRole("dialog", { name: "Locked confirm?" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Dismiss" }),
    ).not.toBeInTheDocument();
  });

  it("should give the built-in confirm an accessible name for a ReactNode title", () => {
    render(
      <ModalProvider>
        <NonStringTitleConfirmExample />
      </ModalProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Ask with nested title" }),
    );

    expect(
      screen.getByRole("dialog", { name: "Delete nested title?" }),
    ).toBeInTheDocument();
  });

  it("should use a custom confirm modal from provider props", async () => {
    render(
      <ModalProvider confirmModal={customConfirmModal}>
        <ConfirmExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(
      screen.getByRole("dialog", { name: "Custom confirm" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Custom cancel" }));

    await waitFor(() => {
      expect(document.body.dataset.confirmed).toBe("false");
    });
  });

  it("should reject dismissed modal promises with ModalDismissError", async () => {
    render(
      <ModalProvider>
        <DismissExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open dismissible" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    await waitFor(() => {
      expect(document.body.dataset.dismissReason).toBe("dismiss");
    });
  });

  it("should dismiss all active modals", async () => {
    render(
      <ModalProvider>
        <CloseAllExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open two" }));

    expect(
      screen.getAllByRole("dialog", { name: "Rename report" }),
    ).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Close all" }));

    await waitFor(() => {
      expect(document.body.dataset.closeAllCount).toBe("2");
    });

    expect(
      screen.queryByRole("dialog", { name: "Rename report" }),
    ).not.toBeInTheDocument();
  });

  it("should dismiss an active modal through its open handle", async () => {
    render(
      <ModalProvider>
        <ExternalDismissExample />
      </ModalProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Open external dismiss" }),
    );

    expect(
      screen.getByRole("dialog", { name: "Rename report" }),
    ).toBeInTheDocument();
    expect(document.body.dataset.externalInstanceId).toBe("modal-0");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss externally" }));

    await waitFor(() => {
      expect(document.body.dataset.externalDismissReason).toBe("dismiss");
    });

    expect(
      screen.queryByRole("dialog", { name: "Rename report" }),
    ).not.toBeInTheDocument();
  });

  it("should reject pending modal promises when the provider unmounts", async () => {
    const { unmount } = render(
      <ModalProvider>
        <ProviderUnmountExample />
      </ModalProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Open before unmount" }),
    );

    unmount();

    await waitFor(() => {
      expect(document.body.dataset.unmountDismissReason).toBe(
        "provider-unmount",
      );
    });
  });

  it("should wrap non-error modal rejections with ModalRejectError", async () => {
    render(
      <ModalProvider>
        <RejectExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open string reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject string" }));

    await waitFor(() => {
      expect(document.body.dataset.rejectValue).toBe("failed");
    });
  });

  it("should preserve error modal rejections", async () => {
    render(
      <ModalProvider>
        <RejectExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open error reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject error" }));

    await waitFor(() => {
      expect(document.body.dataset.rejectMessage).toBe("Boom");
    });
  });

  it("should keep modal provider instances isolated", async () => {
    function ProviderOneExample() {
      const modal = useModalManager();

      const handleOpen = (): void => {
        void modal
          .open(renameReportModal, {
            currentName: "Provider one",
            reportId: "provider-one",
          })
          .then((result) => {
            if (result.status === "renamed") {
              document.body.dataset.providerOneResult = result.name;
            }
          })
          .catch(() => {
            document.body.dataset.providerOneResult = "dismissed";
          });
      };

      return (
        <button type="button" onClick={handleOpen}>
          Open provider one
        </button>
      );
    }

    function ProviderTwoExample() {
      const modal = useModalManager();

      const handleOpen = (): void => {
        void modal
          .open(renameReportModal, {
            currentName: "Provider two",
            reportId: "provider-two",
          })
          .then((result) => {
            if (result.status === "renamed") {
              document.body.dataset.providerTwoResult = result.name;
            }
          })
          .catch(() => {
            document.body.dataset.providerTwoResult = "dismissed";
          });
      };

      return (
        <button type="button" onClick={handleOpen}>
          Open provider two
        </button>
      );
    }

    render(
      <>
        <ModalProvider>
          <ProviderOneExample />
        </ModalProvider>
        <ModalProvider>
          <ProviderTwoExample />
        </ModalProvider>
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open provider one" }));
    fireEvent.click(screen.getByRole("button", { name: "Open provider two" }));

    const modalShells = screen.getAllByRole("dialog", {
      name: "Rename report",
    });

    expect(modalShells).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: "Rename" })[0]);

    await waitFor(() => {
      expect(document.body.dataset.providerOneResult).toBe(
        "Provider one updated",
      );
    });

    expect(document.body.dataset.providerTwoResult).toBeUndefined();
    expect(screen.getByText("Provider two")).toBeInTheDocument();
  });

  it("should keep an open handle bound to the provider that created it", async () => {
    let firstHandle: Optional<ModalHandle<RenameReportResult>>;

    function OpenWithHandleExample({
      currentName,
      onOpen,
    }: {
      currentName: string;
      onOpen?: (handle: ModalHandle<RenameReportResult>) => void;
    }) {
      const modal = useModalManager();

      const handleOpen = (): void => {
        const handle = modal.open(renameReportModal, {
          currentName,
          reportId: currentName,
        });

        onOpen?.(handle);
        void handle.catch(() => undefined);
      };

      return (
        <button type="button" onClick={handleOpen}>
          Open {currentName}
        </button>
      );
    }

    render(
      <>
        <ModalProvider>
          <OpenWithHandleExample
            currentName="Provider one"
            onOpen={(handle) => {
              firstHandle = handle;
            }}
          />
        </ModalProvider>
        <ModalProvider>
          <OpenWithHandleExample currentName="Provider two" />
        </ModalProvider>
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open Provider one" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Provider two" }));

    expect(
      screen.getAllByRole("dialog", { name: "Rename report" }),
    ).toHaveLength(2);
    expect(firstHandle?.instanceId).toBe("modal-0");

    act(() => {
      firstHandle?.dismiss();
    });

    await waitFor(() => {
      expect(
        screen.getAllByRole("dialog", { name: "Rename report" }),
      ).toHaveLength(1);
    });

    expect(screen.getByText("Provider two")).toBeInTheDocument();
  });

  it("should render modals through a custom renderer", () => {
    render(
      <ModalProvider renderer={TestRenderer}>
        <OpenRenameModalExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open rename" }));

    expect(screen.getByTestId("modal-shell")).toHaveAttribute(
      "data-instance-id",
      "modal-0",
    );
    expect(screen.getByTestId("modal-shell").dataset.definitionId).toMatch(
      /^modal-definition-.+$/,
    );
  });

  it("should keep closing modals mounted until closeDelayMs elapses", async () => {
    vi.useFakeTimers();

    render(
      <ModalProvider closeDelayMs={200} renderer={TestRenderer}>
        <OpenRenameModalExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open rename" }));

    expect(screen.getByTestId("modal-shell")).toHaveAttribute(
      "data-status",
      "open",
    );

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect(screen.getByTestId("modal-shell")).toHaveAttribute(
      "data-status",
      "closing",
    );
    expect(
      screen.getByRole("dialog", { name: "Rename report" }),
    ).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(199);
    });

    expect(
      screen.getByRole("dialog", { name: "Rename report" }),
    ).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });

    expect(
      screen.queryByRole("dialog", { name: "Rename report" }),
    ).not.toBeInTheDocument();
  });

  it("should use an updated closeDelayMs for subsequently opened modals", async () => {
    vi.useFakeTimers();

    const { rerender } = render(
      <ModalProvider closeDelayMs={0} renderer={TestRenderer}>
        <OpenRenameModalExample />
      </ModalProvider>,
    );

    rerender(
      <ModalProvider closeDelayMs={200} renderer={TestRenderer}>
        <OpenRenameModalExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open rename" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect(screen.getByTestId("modal-shell")).toHaveAttribute(
      "data-status",
      "closing",
    );

    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.queryByTestId("modal-shell")).not.toBeInTheDocument();
  });

  it.each([0, -1, NaN, -Infinity, Infinity, 2_147_483_648])(
    "should remove immediately with closeDelayMs %s",
    async (closeDelayMs) => {
      vi.useFakeTimers();

      const registry = createModalRegistry({ rename: renameReportModal });

      render(
        <ModalProvider registry={registry} closeDelayMs={closeDelayMs}>
          {null}
        </ModalProvider>,
      );

      let handle: Optional<ModalHandle<RenameReportResult>>;

      act(() => {
        handle = registry.open("rename", {
          currentName: "Draft",
          reportId: "draft",
        });
      });

      assertDefined(handle);

      const removed = vi.fn();
      const removal = handle.whenRemoved().then(removed);

      fireEvent.click(screen.getByRole("button", { name: "Rename" }));

      await expect(handle).resolves.toMatchObject({ status: "renamed" });
      expect(removed).toHaveBeenCalledOnce();
      await removal;
    },
  );

  it("should preserve a scheduled removal when the delay becomes unsupported", async () => {
    vi.useFakeTimers();

    const registry = createModalRegistry({ rename: renameReportModal });
    const maxDelayMs = 2_147_483_647;
    const { rerender } = render(
      <ModalProvider registry={registry} closeDelayMs={maxDelayMs}>
        {null}
      </ModalProvider>,
    );

    function openRename(): ModalHandle<RenameReportResult> {
      let handle: Optional<ModalHandle<RenameReportResult>>;

      act(() => {
        handle = registry.open("rename", {
          currentName: "Draft",
          reportId: "draft",
        });
      });

      assertDefined(handle);

      return handle;
    }

    const delayed = openRename();
    const delayedRemoved = vi.fn();
    const delayedRemoval = delayed.whenRemoved().then(delayedRemoved);

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(delayed).resolves.toMatchObject({ status: "renamed" });

    rerender(
      <ModalProvider registry={registry} closeDelayMs={maxDelayMs + 1}>
        {null}
      </ModalProvider>,
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(maxDelayMs - 1);
    });

    expect(delayedRemoved).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(delayedRemoved).toHaveBeenCalledOnce();

    await delayedRemoval;

    const immediate = openRename();
    const immediateRemoved = vi.fn();
    const immediateRemoval = immediate.whenRemoved().then(immediateRemoved);

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(immediate).resolves.toMatchObject({ status: "renamed" });
    expect(immediateRemoved).toHaveBeenCalledOnce();

    await immediateRemoval;
  });

  it("should clear scheduled modal removal timers when provider unmounts", async () => {
    vi.useFakeTimers();

    const { unmount } = render(
      <ModalProvider closeDelayMs={200} renderer={TestRenderer}>
        <OpenRenameModalExample />
      </ModalProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open rename" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect(vi.getTimerCount()).toBe(1);

    await act(async () => {
      unmount();
    });

    expect(vi.getTimerCount()).toBe(0);
  });

  it("should open typed modals through a provider-bound registry", async () => {
    const registry = createModalRegistry({
      renameReport: renameReportModal,
    });

    render(
      <ModalProvider registry={registry}>
        <div />
      </ModalProvider>,
    );

    expect(registry.isReady()).toBe(true);

    let resultPromise!: ModalHandle<RenameReportResult>;

    act(() => {
      resultPromise = registry.open("renameReport", {
        currentName: "Revenue",
        reportId: "report-1",
      });
    });

    expect(
      await screen.findByRole("dialog", { name: "Rename report" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(resultPromise).resolves.toEqual({
      name: "Revenue updated",
      status: "renamed",
    });
  });

  it("should reject a registry that was not created by createModalRegistry", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    const renderWithInvalidRegistry = (): void => {
      render(
        <ModalProvider registry={{} as never}>
          <div />
        </ModalProvider>,
      );
    };

    assertTypeUtilsAssertion(
      renderWithInvalidRegistry,
      "ModalProvider registry must be created by createModalRegistry",
    );

    consoleError.mockRestore();
  });

  it("should reject an unknown registry key", () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });

    const openUnknownModal = (): void => {
      // @ts-expect-error Deliberately bypass the typed key contract to verify its runtime guard.
      void registry.open("missing", {});
    };

    assertTypeUtilsAssertion(
      openUnknownModal,
      "Modal registry does not contain modal: missing",
    );
  });

  it("should delegate confirm, dismiss, and close-all through a bound registry", async () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });

    render(
      <ModalProvider registry={registry}>
        <div />
      </ModalProvider>,
    );

    let confirmation!: ReturnType<typeof registry.confirm>;

    act(() => {
      confirmation = registry.confirm({ title: "Continue?" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await expect(confirmation).resolves.toEqual({ confirmed: true });

    let dismissed!: ModalHandle<RenameReportResult>;

    act(() => {
      dismissed = registry.open("renameReport", {
        currentName: "Dismissed",
        reportId: "dismissed",
      });
      registry.dismiss(dismissed.instanceId, "dismiss");
    });

    await expect(dismissed).rejects.toMatchObject({ reason: "dismiss" });

    let closed!: ModalHandle<RenameReportResult>;

    act(() => {
      closed = registry.open("renameReport", {
        currentName: "Closed",
        reportId: "closed",
      });
      registry.closeAll("close-all");
    });

    await expect(closed).rejects.toMatchObject({ reason: "close-all" });
  });

  it("should use provider confirmation customization through a bound registry", async () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });

    render(
      <ModalProvider confirmModal={customConfirmModal} registry={registry}>
        <div />
      </ModalProvider>,
    );

    let confirmation!: ReturnType<typeof registry.confirm>;

    act(() => {
      confirmation = registry.confirm({ title: "Continue?" });
    });

    expect(
      screen.getByRole("dialog", { name: "Custom confirm" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Custom cancel" }));

    await expect(confirmation).resolves.toEqual({
      confirmed: false,
      reason: "cancel",
    });
  });

  it("should return a dismissible open handle through a provider-bound registry", async () => {
    const registry = createModalRegistry({
      renameReport: renameReportModal,
    });

    render(
      <ModalProvider registry={registry}>
        <div />
      </ModalProvider>,
    );

    let handle!: ModalHandle<RenameReportResult>;

    act(() => {
      handle = registry.open("renameReport", {
        currentName: "Revenue",
        reportId: "report-1",
      });
    });

    expect(handle.instanceId).toBe("modal-0");

    act(() => {
      handle.dismiss("close-all");
    });

    await expect(handle).rejects.toMatchObject({
      reason: "close-all",
    });
  });

  it("should reject registry calls before it is bound to a provider", () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });

    const openBeforeBinding = (): void => {
      void registry.open("renameReport", {
        currentName: "Revenue",
        reportId: "report-1",
      });
    };

    assertTypeUtilsAssertion(
      openBeforeBinding,
      "Modal registry is not bound to a mounted ModalProvider",
    );
  });

  it("should unbind a registry when its provider unmounts", async () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });
    const { unmount } = render(
      <ModalProvider registry={registry}>
        <div />
      </ModalProvider>,
    );

    expect(registry.isReady()).toBe(true);

    unmount();

    await waitFor(() => {
      expect(registry.isReady()).toBe(false);
    });
  });

  it("should keep a shared registry bound to the previous provider after the latest provider unmounts", async () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });

    const { rerender } = render(
      <SharedRegistryProviders registry={registry} showSecondProvider={true} />,
    );

    let secondResult!: ModalHandle<RenameReportResult>;

    act(() => {
      secondResult = registry.open("renameReport", {
        currentName: "Second",
        reportId: "report-2",
      });
    });

    expect(await screen.findByTestId("second-modal-shell")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(secondResult).resolves.toEqual({
      name: "Second updated",
      status: "renamed",
    });

    rerender(
      <SharedRegistryProviders
        registry={registry}
        showSecondProvider={false}
      />,
    );

    expect(registry.isReady()).toBe(true);

    let firstResult!: ModalHandle<RenameReportResult>;

    act(() => {
      firstResult = registry.open("renameReport", {
        currentName: "First",
        reportId: "report-1",
      });
    });

    expect(await screen.findByTestId("first-modal-shell")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(firstResult).resolves.toEqual({
      name: "First updated",
      status: "renamed",
    });
  });

  it.each([false, true])(
    "should preserve registry routing after configuration refresh (Strict Mode: %s)",
    async (strict) => {
      const registry = createModalRegistry({});
      const initial = (
        <>
          <ModalProvider registry={registry}>{null}</ModalProvider>
          <ModalProvider registry={registry}>{null}</ModalProvider>
        </>
      );
      const updated = (
        <>
          <ModalProvider registry={registry} confirmModal={customConfirmModal}>
            {null}
          </ModalProvider>
          <ModalProvider registry={registry}>{null}</ModalProvider>
        </>
      );
      const { rerender } = render(
        strict ? <StrictMode>{initial}</StrictMode> : initial,
      );

      rerender(strict ? <StrictMode>{updated}</StrictMode> : updated);

      let result: Optional<ReturnType<typeof registry.confirm>>;

      act(() => {
        result = registry.confirm({ title: "Latest provider" });
        void result.catch(() => undefined);
      });

      expect(
        screen.getByRole("dialog", { name: "Latest provider" }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

      await expect(result).resolves.toEqual({ confirmed: true });

      const fallback = (
        <ModalProvider registry={registry} confirmModal={customConfirmModal}>
          {null}
        </ModalProvider>
      );

      // Keep the first provider at the same position while removing the second.
      rerender(strict ? <StrictMode>{fallback}</StrictMode> : fallback);

      act(() => {
        result = registry.confirm({ title: "Updated fallback" });
      });

      expect(
        screen.getByRole("dialog", { name: "Custom confirm" }),
      ).toHaveTextContent("Updated fallback");

      fireEvent.click(screen.getByRole("button", { name: "Custom cancel" }));

      await expect(result).resolves.toEqual({
        confirmed: false,
        reason: "cancel",
      });
    },
  );

  it("should move a provider to a replacement registry with its updated configuration", async () => {
    const original = createModalRegistry({});
    const replacement = createModalRegistry({});
    const { rerender, unmount } = render(
      <ModalProvider registry={original}>{null}</ModalProvider>,
    );

    rerender(
      <ModalProvider registry={replacement} confirmModal={customConfirmModal}>
        {null}
      </ModalProvider>,
    );

    expect(original.isReady()).toBe(false);
    expect(replacement.isReady()).toBe(true);

    let result: Optional<ReturnType<typeof replacement.confirm>>;

    act(() => {
      result = replacement.confirm({ title: "Replacement configuration" });
    });

    expect(
      screen.getByRole("dialog", { name: "Custom confirm" }),
    ).toHaveTextContent("Replacement configuration");

    fireEvent.click(screen.getByRole("button", { name: "Custom cancel" }));

    await expect(result).resolves.toEqual({
      confirmed: false,
      reason: "cancel",
    });

    unmount();

    expect(replacement.isReady()).toBe(false);
  });

  it.each(["manager", "registry"])(
    "should retain a provider-bound confirmation handle through %s",
    async (source) => {
      const registry = createModalRegistry({});
      const { result } = renderHook(() => useModalManager(), {
        wrapper: ({ children }) => (
          <ModalProvider registry={registry}>{children}</ModalProvider>
        ),
      });
      let firstHandle: Optional<ReturnType<typeof registry.confirm>>;

      act(() => {
        const manager = source === "manager" ? result.current : registry;
        firstHandle = manager.confirm({ title: "First owner" });
      });

      const first = firstHandle;

      assertDefined(first);

      const dismissed = expect(first).rejects.toMatchObject({
        reason: "dismiss",
      });

      render(<ModalProvider registry={registry}>{null}</ModalProvider>);

      let secondHandle: Optional<ReturnType<typeof registry.confirm>>;

      act(() => {
        secondHandle = registry.confirm({ title: "Second owner" });
      });

      const second = secondHandle;

      assertDefined(second);

      expect(first.instanceId).toBe(second.instanceId);

      act(() => {
        first.dismiss();
      });

      await dismissed;

      expect(
        screen.queryByRole("dialog", { name: "First owner" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("dialog", { name: "Second owner" }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

      await expect(second).resolves.toEqual({ confirmed: true });
    },
  );

  it("should keep a modal handle attached to the provider that created it", async () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });
    const { rerender } = render(
      <SharedRegistryProviders
        registry={registry}
        showSecondProvider={false}
      />,
    );
    let firstHandle: Optional<ModalHandle<RenameReportResult>>;

    act(() => {
      firstHandle = registry.open("renameReport", {
        currentName: "First",
        reportId: "report-1",
      });
    });

    rerender(
      <SharedRegistryProviders registry={registry} showSecondProvider />,
    );

    let secondHandle: Optional<ModalHandle<RenameReportResult>>;

    act(() => {
      secondHandle = registry.open("renameReport", {
        currentName: "Second",
        reportId: "report-2",
      });
    });

    const attachedFirstHandle = firstHandle;
    const attachedSecondHandle = secondHandle;

    assertDefined(attachedFirstHandle);
    assertDefined(attachedSecondHandle);

    const firstRemoval = attachedFirstHandle.whenRemoved();
    const secondRemoved = vi.fn();

    void attachedSecondHandle.whenRemoved().then(secondRemoved);

    act(() => {
      attachedFirstHandle.dismiss();
    });

    await expect(attachedFirstHandle).rejects.toMatchObject({
      reason: "dismiss",
    });

    await expect(firstRemoval).resolves.toBeUndefined();

    expect(secondRemoved).not.toHaveBeenCalled();
    expect(screen.queryByTestId("first-modal-shell")).not.toBeInTheDocument();
    expect(screen.getByTestId("second-modal-shell")).toBeInTheDocument();

    act(() => {
      attachedSecondHandle.dismiss();
    });

    await expect(attachedSecondHandle).rejects.toMatchObject({
      reason: "dismiss",
    });

    await expect(attachedSecondHandle.whenRemoved()).resolves.toBeUndefined();
    expect(secondRemoved).toHaveBeenCalledTimes(1);
  });

  it("should preserve registry-driven modal behavior through Strict Mode effect replay", async () => {
    const registry = createModalRegistry({ renameReport: renameReportModal });
    const { unmount } = render(
      <StrictMode>
        <ModalProvider registry={registry}>
          <div />
        </ModalProvider>
      </StrictMode>,
    );

    expect(registry.isReady()).toBe(true);

    let handle!: ModalHandle<RenameReportResult>;

    act(() => {
      handle = registry.open("renameReport", {
        currentName: "Strict Mode",
        reportId: "strict-mode",
      });
    });

    expect(
      await screen.findByRole("dialog", { name: "Rename report" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(handle).resolves.toEqual({
      name: "Strict Mode updated",
      status: "renamed",
    });

    unmount();

    expect(registry.isReady()).toBe(false);
  });

  it("should throw when useModalManager is used outside ModalProvider", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    const renderWithoutProvider = (): void => {
      render(<OpenRenameModalExample />);
    };

    assertTypeUtilsAssertion(
      renderWithoutProvider,
      "Modal lifecycle must be used within ModalProvider",
    );

    consoleError.mockRestore();
  });
});
