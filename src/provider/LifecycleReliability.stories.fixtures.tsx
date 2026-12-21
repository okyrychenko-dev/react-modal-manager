import { Component, useState } from "react";
import { ModalDismissError } from "../errors";
import { ModalProvider } from "../provider";
import { createModal, createModalRegistry } from "../registry";
import { StoryLayout, styles } from "../stories";
import type { ReactNode } from "react";
import type { ModalRegistry } from "../registry";
import type { ModalComponentProps } from "../types";
import type { ModalRendererProps } from "../viewport";

interface BoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

class RecoveryBoundary extends Component<BoundaryProps> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return this.props.fallback;
    }

    return this.props.children;
  }
}

function BrokenContent(): never {
  throw new Error("Story dialog content failed");
}

function RecoverableDialog({
  dismiss,
}: ModalComponentProps<undefined, never>): ReactNode {
  function handleDismiss(): void {
    dismiss();
  }

  const fallback = (
    <section aria-label="Failed dialog" className={styles.modal} role="dialog">
      <h2 className={styles.modalTitle}>Dialog could not render</h2>
      <div className={styles.modalActions}>
        <button className={styles.button} onClick={handleDismiss} type="button">
          Dismiss failed dialog
        </button>
      </div>
    </section>
  );

  return (
    <RecoveryBoundary fallback={fallback}>
      <BrokenContent />
    </RecoveryBoundary>
  );
}

function WorkingDialog({
  close,
}: ModalComponentProps<undefined, string>): ReactNode {
  function handleSave(): void {
    close("Saved");
  }

  return (
    <section aria-label="Working dialog" className={styles.modal} role="dialog">
      <h2 className={styles.modalTitle}>Working dialog</h2>
      <div className={styles.modalActions}>
        <button
          className={`${styles.button} ${styles.buttonPrimary}`}
          onClick={handleSave}
          type="button"
        >
          Save dialog
        </button>
      </div>
    </section>
  );
}

export const workingModal = createModal({ component: WorkingDialog });
const brokenModal = createModal({ component: RecoverableDialog });

function createRecoveryRegistry(): ModalRegistry<{
  working: typeof workingModal;
  broken: typeof brokenModal;
}> {
  return createModalRegistry({ working: workingModal, broken: brokenModal });
}

function createRemovalRegistry(): ModalRegistry<{
  working: typeof workingModal;
}> {
  return createModalRegistry({ working: workingModal });
}

export function RecoveryDemo(): ReactNode {
  const [registry] = useState(createRecoveryRegistry);
  const [recovery, setRecovery] = useState("Idle");
  const [result, setResult] = useState("Idle");

  function handleOpenWorking(): void {
    void openWorking();
  }

  function handleOpenBroken(): void {
    void openBroken();
  }

  async function openWorking(): Promise<void> {
    try {
      setResult(await registry.open("working"));
    } catch {
      return;
    }
  }

  async function openBroken(): Promise<void> {
    const handle = registry.open("broken");
    let recoveryResult = "Unexpected outcome";

    try {
      await handle;
    } catch (error) {
      if (error instanceof ModalDismissError) {
        recoveryResult = "Failed dialog removed";
      }
    }

    await handle.whenRemoved();
    setRecovery(recoveryResult);
  }

  return (
    <StoryLayout
      title="Render Error Recovery"
      description="Open a working dialog and a failing dialog. Dismiss the failed dialog from its fallback, then save the working dialog."
      results={[
        { label: "Recovery", value: recovery },
        { label: "Result", value: result },
      ]}
    >
      <ModalProvider registry={registry}>
        <div className={styles.buttonRow}>
          <button
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={handleOpenWorking}
            type="button"
          >
            Open working dialog
          </button>
          <button
            className={styles.button}
            onClick={handleOpenBroken}
            type="button"
          >
            Open failed dialog
          </button>
        </div>
      </ModalProvider>
    </StoryLayout>
  );
}

function ExitRenderer({ children, modal }: ModalRendererProps): ReactNode {
  const fallback = <p className={styles.modalText}>Exit content failed</p>;

  let content = children;

  if (modal.status === "closing") {
    content = <BrokenContent />;
  }

  return <RecoveryBoundary fallback={fallback}>{content}</RecoveryBoundary>;
}

interface RemovalDemoProps {
  closeDelayMs: number;
  failDuringExit?: boolean;
  allowDelayUpdate?: boolean;
}

export function RemovalDemo({
  closeDelayMs,
  failDuringExit,
  allowDelayUpdate,
}: RemovalDemoProps): ReactNode {
  const [registry] = useState(createRemovalRegistry);
  const [result, setResult] = useState("Idle");
  const [removal, setRemoval] = useState("Idle");
  const [useInvalidDelay, setUseInvalidDelay] = useState(false);
  const [mounted, setMounted] = useState(true);

  let title = "Modal Removal";
  let description =
    "Open and save a dialog to observe when its handle settles and when the dialog is removed.";
  let renderer: typeof ExitRenderer | undefined;
  let activeCloseDelayMs = closeDelayMs;

  if (failDuringExit) {
    title = "Exit Render Error";
    description =
      "Save the dialog to trigger a render error during closing and observe the result and removal.";
    renderer = ExitRenderer;
  }

  if (useInvalidDelay) {
    activeCloseDelayMs = NaN;
  }

  function handleUseInvalidDelay(): void {
    setUseInvalidDelay(true);
  }

  function handleUnmount(): void {
    setMounted(false);
  }

  function handleOpenDialog(): void {
    void openDialog();
  }

  async function openDialog(): Promise<void> {
    const handle = registry.open("working");
    const removed = handle.whenRemoved();

    try {
      setResult(await handle);
      const timing = await Promise.race([removed, Promise.resolve("pending")]);
      if (timing !== "pending") {
        setRemoval("Removed immediately");
        return;
      }

      setRemoval("Removal pending");
      await removed;
      setRemoval("Removed after delay");
    } catch (error) {
      if (error instanceof ModalDismissError) {
        setResult("Dismissed");
        return;
      }

      setResult("Unexpected outcome");
    }
  }

  return (
    <StoryLayout
      title={title}
      description={description}
      results={[
        { label: "Result", value: result },
        { label: "Removal", value: removal },
      ]}
    >
      {mounted && (
        <ModalProvider
          registry={registry}
          closeDelayMs={activeCloseDelayMs}
          renderer={renderer}
        >
          <div className={styles.buttonRow}>
            <button
              className={`${styles.button} ${styles.buttonPrimary}`}
              onClick={handleOpenDialog}
              type="button"
            >
              Open dialog
            </button>
            {allowDelayUpdate && (
              <>
                <button
                  className={styles.button}
                  onClick={handleUseInvalidDelay}
                  type="button"
                >
                  Use invalid delay
                </button>
                <button
                  className={styles.button}
                  onClick={handleUnmount}
                  type="button"
                >
                  Unmount provider
                </button>
              </>
            )}
          </div>
        </ModalProvider>
      )}
    </StoryLayout>
  );
}
