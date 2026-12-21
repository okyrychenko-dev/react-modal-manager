import { type Optional, assertDefined } from "@okyrychenko-dev/type-utils";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Component } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModalDismissError } from "../../errors";
import { createModal, createModalRegistry } from "../../registry";
import { ModalProvider } from "../ModalProvider";
import { renameReportModal } from "./ModalProvider.fixtures";
import type { ReactNode } from "react";
import type { ModalHandle } from "../../hooks";
import type { ModalComponentProps } from "../../types";
import type { ModalRendererProps } from "../../viewport";
import type { RenameReportResult } from "./ModalProvider.fixtures";

interface RecoveryBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

class RecoveryBoundary extends Component<RecoveryBoundaryProps> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render(): ReactNode {
    const { children, fallback } = this.props;
    return this.state.failed ? fallback : children;
  }
}

function BrokenContent(): never {
  throw new Error("Dialog content failed");
}

function RecoverableDialog({
  dismiss,
}: ModalComponentProps<undefined, never>): ReactNode {
  function dismissFailedDialog(): void {
    dismiss();
  }

  const fallback = (
    <button type="button" onClick={dismissFailedDialog}>
      Dismiss failed dialog
    </button>
  );

  return (
    <RecoveryBoundary fallback={fallback}>
      <BrokenContent />
    </RecoveryBoundary>
  );
}

const recoverableDialog = createModal<undefined, never>({
  component: RecoverableDialog,
});

function FailingExitRenderer({
  children,
  modal,
}: ModalRendererProps): ReactNode {
  const fallback = <p>Exit content failed</p>;

  return (
    <RecoveryBoundary fallback={fallback}>
      {modal.status === "closing" ? <BrokenContent /> : children}
    </RecoveryBoundary>
  );
}

describe("modal render recovery", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("should dismiss a failed dialog through its fallback and leave another dialog usable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const registry = createModalRegistry({
      broken: recoverableDialog,
      rename: renameReportModal,
    });

    render(<ModalProvider registry={registry}>{null}</ModalProvider>);

    let failed: Optional<ModalHandle<never>>;
    let neighbor: Optional<ModalHandle<RenameReportResult>>;

    act(() => {
      neighbor = registry.open("rename", {
        currentName: "Draft",
        reportId: "draft",
      });
      failed = registry.open("broken");
    });

    assertDefined(failed);
    assertDefined(neighbor);

    const outcome = failed.catch((error: unknown) => error);
    const removed = failed.whenRemoved();

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss failed dialog" }),
    );

    const error = await outcome;

    expect(error).toBeInstanceOf(ModalDismissError);
    expect(error).toMatchObject({ reason: "dismiss" });

    await removed;

    expect(
      screen.queryByRole("button", { name: "Dismiss failed dialog" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    await expect(neighbor).resolves.toEqual({
      status: "renamed",
      name: "Draft updated",
    });
  });

  it("should preserve the result and complete removal when rendering fails during exit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers();

    const registry = createModalRegistry({ rename: renameReportModal });

    render(
      <ModalProvider
        registry={registry}
        closeDelayMs={100}
        renderer={FailingExitRenderer}
      >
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

    const removed = handle.whenRemoved();

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect(screen.getByText("Exit content failed")).toBeInTheDocument();
    await expect(handle).resolves.toEqual({
      status: "renamed",
      name: "Draft updated",
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
      await removed;
    });

    expect(screen.queryByText("Exit content failed")).not.toBeInTheDocument();
  });
});
