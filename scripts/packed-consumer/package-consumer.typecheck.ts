import {
  ModalProvider,
  createModal,
  createModalRegistry,
  useOwnedModalHandles,
} from "@okyrychenko-dev/react-modal-manager";
import type {
  ConfirmModalResult,
  ModalComponentProps,
  ModalHandle,
  ModalInstanceId,
  ModalManager,
  ModalRendererProps,
  OwnedModalHandles,
} from "@okyrychenko-dev/react-modal-manager";
import type { ComponentProps, ReactNode } from "react";

interface RenameInput {
  currentName: string;
}

type RenameResult =
  | { name: string; status: "renamed" }
  | { status: "cancelled" };

function RenameModal({
  input,
}: ModalComponentProps<RenameInput, RenameResult>): ReactNode {
  input.currentName satisfies string;
  return null;
}

const renameModal = createModal<RenameInput, RenameResult>({
  component: RenameModal,
});
const registry = createModalRegistry({ rename: renameModal });

declare const manager: ModalManager;
declare function expectType<T>(value: T): void;

const handle: ModalHandle<RenameResult> = registry.open("rename", {
  currentName: "Quarterly report",
});

// @ts-expect-error The registry input must match the selected definition.
registry.open("rename", { reportName: "Quarterly report" });
// @ts-expect-error A modal with required input must receive it.
manager.open(renameModal);
// @ts-expect-error A registry entry with required input must receive it.
registry.open("rename");

type EmptyModalValue = ReturnType<VoidFunction>;

function InfoModal(
  _: ModalComponentProps<EmptyModalValue, EmptyModalValue>,
): ReactNode {
  return null;
}

const infoModal = createModal<EmptyModalValue, EmptyModalValue>({
  component: InfoModal,
});
const infoRegistry = createModalRegistry({ info: infoModal });
const directInfoHandle: ModalHandle<EmptyModalValue> = manager.open(infoModal);
const registryInfoHandle: ModalHandle<EmptyModalValue> =
  infoRegistry.open("info");

const confirmation: ModalHandle<ConfirmModalResult> = manager.confirm({
  title: "Continue?",
});

const registryConfirmation: ModalHandle<ConfirmModalResult> = registry.confirm({
  title: "Registry confirmation",
});

expectType<Promise<ConfirmModalResult>>(confirmation);
expectType<ModalInstanceId>(confirmation.instanceId);
expectType<ModalInstanceId>(registryConfirmation.instanceId);
expectType<Array<Promise<void>>>([
  handle.whenRemoved(),
  directInfoHandle.whenRemoved(),
  registryInfoHandle.whenRemoved(),
  confirmation.whenRemoved(),
  registryConfirmation.whenRemoved(),
]);

confirmation.dismiss();
registryConfirmation.dismiss("close-all");

confirmation.then((result) => {
  if (!result.confirmed) {
    const reason: "cancel" | "dismiss" = result.reason;
    return reason;
  }
  return result.confirmed;
});

function Renderer({ children, modal }: ModalRendererProps): ReactNode {
  modal.status satisfies "open" | "closing";
  return children;
}

expectType<ComponentProps<typeof ModalProvider>>({
  children: null,
  renderer: Renderer,
});

declare const owner: OwnedModalHandles;

const tracked = owner.track(handle);

expectType<Promise<RenameResult>>(tracked);
expectType<() => boolean>(owner.captureLifetime());

owner.dismissAll();
// @ts-expect-error Tracking requires a modal handle with its own dismiss method.
owner.track(tracked);

// @ts-expect-error The tracked promise must keep its declared result type.
expectType<Promise<number>>(tracked);

expectType<() => OwnedModalHandles>(useOwnedModalHandles);
