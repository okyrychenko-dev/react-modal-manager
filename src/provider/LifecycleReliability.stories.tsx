import { expect, fn, spyOn, waitFor, within } from "storybook/test";
import { createModalLifecycle } from "../lifecycle";
import {
  RecoveryDemo,
  RemovalDemo,
  workingModal,
} from "./LifecycleReliability.stories.fixtures";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement } from "react";

const meta = {
  title: "Context/ModalProvider/Lifecycle Reliability",
  component: RemovalDemo,
} satisfies Meta<typeof RemovalDemo>;

export default meta;

type Story = StoryObj<typeof meta>;
type PlayContext = Parameters<NonNullable<Story["play"]>>[0];

function renderRecoveryDemo(): ReactElement {
  return <RecoveryDemo />;
}

function renderSubscriberTest(): ReactElement {
  return <></>;
}

export const RenderRecovery: Story = {
  args: { closeDelayMs: 0 },
  render: renderRecoveryDemo,
};

export const ExitRenderRecovery: Story = {
  args: { closeDelayMs: 800, failDuringExit: true },
};

export const CloseDelay: Story = {
  args: { closeDelayMs: 0 },
};

export const MaximumDelayAndUpdate: Story = {
  args: { closeDelayMs: 2_147_483_647, allowDelayUpdate: true },
};

async function playRenderRecovery({
  canvasElement,
  userEvent,
}: PlayContext): Promise<void> {
  const canvas = within(canvasElement);

  await userEvent.click(
    canvas.getByRole("button", { name: "Open working dialog" }),
  );
  await userEvent.click(
    canvas.getByRole("button", { name: "Open failed dialog" }),
  );
  await userEvent.click(
    await canvas.findByRole("button", { name: "Dismiss failed dialog" }),
  );

  await expect(await canvas.findByText("Failed dialog removed")).toBeVisible();
  await expect(
    canvas.queryByRole("button", { name: "Dismiss failed dialog" }),
  ).not.toBeInTheDocument();

  await userEvent.click(canvas.getByRole("button", { name: "Save dialog" }));

  await expect(await canvas.findByText("Saved")).toBeVisible();
}

export const RenderRecoveryInteraction: Story = {
  ...RenderRecovery,
  tags: ["!dev", "!autodocs"],
  play: playRenderRecovery,
};

async function playExitRenderRecovery({
  canvasElement,
  userEvent,
}: PlayContext): Promise<void> {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByRole("button", { name: "Open dialog" }));
  await userEvent.click(canvas.getByRole("button", { name: "Save dialog" }));

  await expect(await canvas.findByText("Saved")).toBeVisible();
  await expect(canvas.getByText("Exit content failed")).toBeVisible();
  await expect(
    await canvas.findByText("Removed after delay", {}, { timeout: 3000 }),
  ).toBeVisible();
  await expect(
    canvas.queryByText("Exit content failed"),
  ).not.toBeInTheDocument();
}

export const ExitRenderRecoveryInteraction: Story = {
  ...ExitRenderRecovery,
  tags: ["!dev", "!autodocs"],
  play: playExitRenderRecovery,
};

async function playImmediateRemoval({
  canvasElement,
  userEvent,
}: PlayContext): Promise<void> {
  const canvas = within(canvasElement);

  await userEvent.click(canvas.getByRole("button", { name: "Open dialog" }));
  await userEvent.click(canvas.getByRole("button", { name: "Save dialog" }));

  await expect(await canvas.findByText("Saved")).toBeVisible();
  await expect(canvas.getByText("Removed immediately")).toBeVisible();
  await expect(
    canvas.queryByRole("button", { name: "Save dialog" }),
  ).not.toBeInTheDocument();
}

const immediateRemoval: Story = {
  ...CloseDelay,
  play: playImmediateRemoval,
};

export const ZeroDelayInteraction: Story = {
  ...immediateRemoval,
  tags: ["!dev", "!autodocs"],
};
export const NegativeDelayInteraction: Story = {
  ...immediateRemoval,
  tags: ["!dev", "!autodocs"],
  args: { closeDelayMs: -1 },
};
export const NaNDelayInteraction: Story = {
  ...immediateRemoval,
  tags: ["!dev", "!autodocs"],
  args: { closeDelayMs: NaN },
};
export const PositiveInfinityDelayInteraction: Story = {
  ...immediateRemoval,
  tags: ["!dev", "!autodocs"],
  args: { closeDelayMs: Infinity },
};
export const NegativeInfinityDelayInteraction: Story = {
  ...immediateRemoval,
  tags: ["!dev", "!autodocs"],
  args: { closeDelayMs: -Infinity },
};
export const DelayAboveTimerLimitInteraction: Story = {
  ...immediateRemoval,
  tags: ["!dev", "!autodocs"],
  args: { closeDelayMs: 2_147_483_648 },
};

async function playMaximumDelayAndUpdate({
  canvasElement,
  userEvent,
}: PlayContext): Promise<void> {
  const canvas = within(canvasElement);
  const open = canvas.getByRole("button", { name: "Open dialog" });
  const save = { name: "Save dialog" };

  await userEvent.click(open);
  await userEvent.click(canvas.getByRole("button", save));

  await expect(await canvas.findByText("Removal pending")).toBeVisible();

  await userEvent.click(
    canvas.getByRole("button", { name: "Use invalid delay" }),
  );
  await expect(canvas.getByRole("button", save)).toBeVisible();

  await userEvent.click(open);

  const dialogs = canvas.getAllByRole("button", save);

  await expect(dialogs).toHaveLength(2);

  await userEvent.click(dialogs[1]);

  await expect(await canvas.findByText("Removed immediately")).toBeVisible();
  await expect(canvas.getAllByRole("button", save)).toHaveLength(1);

  await userEvent.click(
    canvas.getByRole("button", { name: "Unmount provider" }),
  );

  await expect(canvas.queryByRole("button", save)).not.toBeInTheDocument();
}

export const MaximumDelayAndUpdateInteraction: Story = {
  ...MaximumDelayAndUpdate,
  tags: ["!dev", "!autodocs"],
  play: playMaximumDelayAndUpdate,
};

async function playThrowingSubscriber(): Promise<void> {
  const lifecycle = createModalLifecycle({ closeDelayMs: 20 });
  const failure = new Error("Story lifecycle subscriber failed");
  const report = spyOn(console, "error").mockImplementation(
    ignoreExpectedReport,
  );
  const healthyObserver = fn();
  const unsubscribe = lifecycle.subscribe(throwSubscriberError);

  function ignoreExpectedReport(): void {
    // The spy captures the expected report for the assertions below.
  }

  function throwSubscriberError(): never {
    throw failure;
  }

  async function expectSubscriberReport(): Promise<void> {
    await expect(report).toHaveBeenCalledWith(
      "Modal lifecycle subscriber failed",
      failure,
    );
  }

  lifecycle.subscribe(healthyObserver);

  try {
    const handle = lifecycle.open(workingModal, undefined);
    const removal = handle.whenRemoved();

    handle.dismiss();

    await expect(handle).rejects.toMatchObject({ reason: "dismiss" });

    await removal;

    await expect(lifecycle.getSnapshot().instances).toHaveLength(0);
    await expect(healthyObserver).toHaveBeenCalledTimes(3);

    const pending = lifecycle.open(workingModal, undefined);
    const pendingRemoval = pending.whenRemoved();

    lifecycle.dispose();

    await expect(pending).rejects.toMatchObject({
      reason: "provider-unmount",
    });

    await pendingRemoval;

    await expect(lifecycle.getSnapshot().instances).toHaveLength(0);
    await expect(healthyObserver).toHaveBeenCalledTimes(5);

    await waitFor(expectSubscriberReport);
  } finally {
    unsubscribe();
    lifecycle.dispose();
    report.mockRestore();
  }
}

export const ThrowingSubscriberInteraction: Story = {
  args: { closeDelayMs: 0 },
  tags: ["!dev", "!autodocs"],
  render: renderSubscriberTest,
  play: playThrowingSubscriber,
};
